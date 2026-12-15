-- Project Overview cockpit, phase O3 (doc 02-01-00-02): adds the commercial and procurement figures to
-- project_overview_summary(). Same function, signature and grants; security invoker, so RLS applies.
--
-- cash (still null unless the caller may view this project's QS claims) gains the variation orders and the latest
--   claim: approved = approved or implemented VOs, pending = submitted VOs (the rules of the Overview's commercial
--   strip, lib/project/projects/commercial-summary.ts). Certified and paid keep the portfolio_money convention
--   (certified_amount of certified and paid claims).
-- procurement: PRs and POs of the project grouped along the buying flow, POs past their expected delivery date and
--   not yet delivered, and the items waiting for approval with the oldest wait.

create or replace function public.project_overview_summary(p_project_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  select case when pr.id is null then null else jsonb_build_object(
    'settings', (select to_jsonb(s) - 'id' - 'updated_by' - 'updated_at' from public.portfolio_health_settings s limit 1),
    'project', jsonb_build_object(
      'id', pr.id,
      'status', pr.project_status,
      'type', pr.project_type,
      'currency', coalesce(pr.currency, 'USD'),
      'contract_value', pr.contract_value,
      'progress', coalesce(pr.progress_percentage, 0),
      'start_date', pr.start_date,
      'end_date', pr.end_date,
      'data_date', pr.data_date
    ),
    'health', jsonb_build_object(
      'tasks', (select count(*) from public.wbs_tasks t where t.project_id = pr.id),
      'delayed_tasks', (select count(*) from public.wbs_tasks t where t.project_id = pr.id
                          and t.delay_status in ('delayed', 'blocked')),
      'hse_open', (select count(*) from public.hse_incidents h where h.project_id = pr.id
                     and h.status in ('reported', 'investigating')),
      'pending_approvals', w.n,
      'oldest_pending_days', coalesce(w.oldest_days, 0)
    ),
    'tasks', (
      select jsonb_build_object(
        'total', count(*),
        'done', count(*) filter (where t.status in ('approved', 'closed', 'completed')),
        'cancelled', count(*) filter (where t.status = 'cancelled'),
        'overdue', count(*) filter (where t.end_date < current_date
                                     and t.status not in ('approved', 'closed', 'completed', 'cancelled'))
      )
      from public.wbs_tasks t where t.project_id = pr.id
    ),
    'planning', (
      select jsonb_build_object(
        'not_started', count(*) filter (where t.status in ('open', 'assigned')),
        'in_progress', count(*) filter (where t.status in ('in_progress', 'paused', 'review', 'submitted')),
        'blocked', count(*) filter (where t.status in ('blocked', 'rejected')),
        'done', count(*) filter (where t.status in ('approved', 'closed', 'completed')),
        'due_14d', count(*) filter (where t.end_date between current_date and current_date + 14
                                     and t.status not in ('approved', 'closed', 'completed', 'cancelled')),
        'late_start', count(*) filter (where t.start_date < current_date and t.status in ('open', 'assigned')),
        'milestones', coalesce((
          select jsonb_agg(jsonb_build_object('name', ms.name, 'date', ms.d, 'source', ms.source) order by ms.d)
          from (
            select * from (
              select ms0.name, ms0.d, ms0.source from (
                select cm.name, coalesce(cm.revised_date, cm.contract_date) as d, 'contract' as source,
                       coalesce(lt.status in ('approved', 'closed', 'completed'), false) as done
                from public.plan_contract_milestones cm
                left join public.wbs_tasks lt on lt.id = cm.task_id
                where cm.project_id = pr.id
                union all
                select mt.task_name, mt.end_date, 'programme', mt.status in ('approved', 'closed', 'completed')
                from public.wbs_tasks mt
                where mt.project_id = pr.id and mt.is_milestone and mt.status <> 'cancelled'
              ) ms0
              where not ms0.done and ms0.d >= current_date
              order by ms0.d
              limit 4
            ) x
          ) ms
        ), '[]'::jsonb),
        'milestones_overdue', (
          select count(*) from (
            select coalesce(cm.revised_date, cm.contract_date) as d,
                   coalesce(lt.status in ('approved', 'closed', 'completed'), false) as done
            from public.plan_contract_milestones cm
            left join public.wbs_tasks lt on lt.id = cm.task_id
            where cm.project_id = pr.id
            union all
            select mt.end_date, mt.status in ('approved', 'closed', 'completed')
            from public.wbs_tasks mt
            where mt.project_id = pr.id and mt.is_milestone and mt.status <> 'cancelled'
          ) mo where not mo.done and mo.d < current_date
        ),
        'milestones_total', (
          (select count(*) from public.plan_contract_milestones cm where cm.project_id = pr.id)
          + (select count(*) from public.wbs_tasks mt where mt.project_id = pr.id and mt.is_milestone and mt.status <> 'cancelled')
        )
      )
      from public.wbs_tasks t where t.project_id = pr.id
    ),
    'site', jsonb_build_object(
      'units_active', (select count(*) from public.dr_reporting_units u where u.project_id = pr.id and u.status = 'Active'),
      'last_report_date', (select max(r.report_date) from public.dr_reports r where r.project_id = pr.id),
      'days', coalesce((
        select jsonb_agg(jsonb_build_object('date', d.report_date, 'reports', d.reports, 'workers', d.workers) order by d.report_date)
        from (
          select r.report_date, count(*) as reports,
                 coalesce(sum((select sum(m.reported_count) from public.dr_report_versions v
                               join public.dr_manpower m on m.version_id = v.id
                               where v.report_id = r.id and v.version_no = r.current_version_no)), 0) as workers
          from public.dr_reports r
          where r.project_id = pr.id and r.report_date > current_date - 30 and r.report_date <= current_date
          group by r.report_date
        ) d
      ), '[]'::jsonb)
    ),
    'procurement', jsonb_build_object(
      'prs', (select jsonb_build_object(
          'total', count(*) filter (where x.approval_status not in ('cancelled')),
          'draft', count(*) filter (where x.approval_status = 'draft'),
          'in_approval', count(*) filter (where x.approval_status in ('submitted', 'under_budget_review')),
          'approved', count(*) filter (where x.approval_status in ('approved', 'closed')),
          'returned', count(*) filter (where x.approval_status in ('returned', 'rejected'))
        ) from public.procurement_prs x where x.project_id = pr.id),
      'pos', (select jsonb_build_object(
          'total', count(*) filter (where x.status <> 'cancelled'),
          'draft', count(*) filter (where x.status = 'draft'),
          'in_approval', count(*) filter (where x.status = 'submitted'),
          'open', count(*) filter (where x.status in ('approved', 'issued', 'on_hold')),
          'part_delivered', count(*) filter (where x.status = 'partially_delivered'),
          'delivered', count(*) filter (where x.status in ('delivered', 'under_invoice_match', 'closed')),
          'late', count(*) filter (where x.delivery_date_expected < current_date
                                     and x.status in ('approved', 'issued', 'partially_delivered'))
        ) from public.procurement_pos x where x.project_id = pr.id),
      'waiting', (select jsonb_build_object('count', count(*), 'oldest_days', coalesce(max(floor(extract(epoch from now() - q.at) / 86400))::int, 0))
        from (
          select coalesce(x.status_changed_at, x.created_at) as at from public.procurement_prs x
            where x.project_id = pr.id and x.approval_status in ('submitted', 'under_budget_review')
          union all
          select coalesce(x.submitted_at, x.created_at) from public.procurement_pos x
            where x.project_id = pr.id and x.status = 'submitted'
        ) q)
    ),
    'cash', case
      when public.qs_has_permission('qs', 'claims', 'view')
        or public.qs_has_project_permission('qs', 'claims', 'view', pr.id)
      then (
        select jsonb_build_object(
          'certified', coalesce(sum(coalesce(q.certified_amount, 0)) filter (where q.status in ('certified', 'paid')), 0),
          'paid', coalesce(sum(coalesce(q.certified_amount, 0)) filter (where q.status = 'paid'), 0),
          'claims', count(*) filter (where q.status in ('certified', 'paid')),
          'vo_approved_count', (select count(*) from public.qs_variation_orders v where v.project_id = pr.id and v.status in ('approved', 'implemented')),
          'vo_approved_amount', (select coalesce(sum(v.total_amount), 0) from public.qs_variation_orders v where v.project_id = pr.id and v.status in ('approved', 'implemented')),
          'vo_pending_count', (select count(*) from public.qs_variation_orders v where v.project_id = pr.id and v.status = 'submitted'),
          'vo_pending_amount', (select coalesce(sum(v.total_amount), 0) from public.qs_variation_orders v where v.project_id = pr.id and v.status = 'submitted'),
          'latest_claim', (select jsonb_build_object('number', l.claim_number, 'status', l.status, 'period_end', l.period_end)
                           from public.qs_progress_claims l where l.project_id = pr.id
                           order by l.claim_number desc limit 1)
        )
        from public.qs_progress_claims q where q.project_id = pr.id
      )
      else null
    end
  ) end
  from (select 1) one
  left join public.projects pr on pr.id = p_project_id
  left join lateral (
    select count(*)::int as n,
           max(floor(extract(epoch from now() - at) / 86400))::int as oldest_days
    from (
      select coalesce(x.status_changed_at, x.created_at) as at from public.procurement_prs x
        where x.project_id = pr.id and x.approval_status in ('submitted', 'under_budget_review')
      union all
      select coalesce(x.submitted_at, x.created_at) from public.procurement_pos x
        where x.project_id = pr.id and x.status = 'submitted'
      union all
      select coalesce(x.submitted_at, x.created_at) from public.qs_progress_claims x
        where x.project_id = pr.id and x.status in ('internal_review', 'pm_endorsed', 'submitted')
      union all
      select coalesce(x.submitted_at, x.created_at) from public.qs_variation_orders x
        where x.project_id = pr.id and x.status = 'submitted'
    ) q
  ) w on true;
$$;

revoke execute on function public.project_overview_summary(uuid) from public, anon;
grant execute on function public.project_overview_summary(uuid) to authenticated;

comment on function public.project_overview_summary(uuid) is
  'Project Overview cockpit (doc 02-01-00-02): health counts (same rules as portfolio_health), task totals, planning, site, procurement and, for QS claim viewers, certified, paid, variation orders and the latest claim. Security invoker.';
