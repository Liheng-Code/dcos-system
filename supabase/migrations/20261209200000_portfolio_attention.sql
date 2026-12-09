-- Project dashboard, All Projects view, phase 3 (doc 02-01-00-01): the cross-project "needs attention" feed.
-- One function, security invoker (RLS decides what each user sees), additive. Same project set as the health
-- table: current delivery projects. Day limits come from portfolio_health_settings (approval_days_*), so one
-- set of rules drives both the health table and this feed.
--   approvals   PR, PO, claim, VO waiting longer than the amber limit
--   incidents   every open HSE incident (red when serious or critical)
--   tasks       overdue tasks, one line per project

create or replace function public.portfolio_attention(
  p_limit   integer default 20,
  p_manager uuid default null,
  p_type    text default null
) returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  with cfg as (
    select approval_days_amber as amber, approval_days_red as red from public.portfolio_health_settings limit 1
  ),
  pj as (
    select id, project_code, project_name from public.projects
    where project_type <> 'tender' and project_status in ('pending_approval', 'active', 'on_hold')
      and (p_manager is null or project_manager_id = p_manager)
      and (p_type is null or project_type = p_type)
  ),
  raw as (
    select 'approval'::text kind, 'Purchase request'::text label, x.id, x.project_id, x.pr_number as ref, null::text as title,
           x.approval_status as status, coalesce(x.status_changed_at, x.created_at) as since, null::text severity, 1 n
      from public.procurement_prs x where x.approval_status in ('submitted', 'under_budget_review')
    union all
    select 'approval', 'Purchase order', x.id, x.project_id, x.po_number, null, x.status, coalesce(x.submitted_at, x.created_at), null, 1
      from public.procurement_pos x where x.status = 'submitted'
    union all
    select 'approval', 'Progress claim', x.id, x.project_id, x.claim_number::text, null, x.status, coalesce(x.submitted_at, x.created_at), null, 1
      from public.qs_progress_claims x where x.status in ('internal_review', 'pm_endorsed', 'submitted')
    union all
    select 'approval', 'Variation order', x.id, x.project_id, x.vo_number, x.title, x.status, coalesce(x.submitted_at, x.created_at), null, 1
      from public.qs_variation_orders x where x.status = 'submitted'
    union all
    select 'hse', 'HSE incident', x.id, x.project_id, x.incident_number, left(x.description, 120), x.status,
           x.incident_date::timestamptz, x.severity, 1
      from public.hse_incidents x where x.status in ('reported', 'investigating')
    union all
    select 'tasks', 'Overdue tasks', null::uuid, t.project_id, null, null, 'overdue', min(t.end_date)::timestamptz, null, count(*)::int
      from public.wbs_tasks t
      where t.end_date < public.dcos_today() and coalesce(t.progress, 0) < 100
        and t.status not in ('approved', 'closed', 'cancelled', 'completed', 'rejected')
      group by t.project_id
  ),
  scored as (
    select r.*, pj.project_code, pj.project_name,
           greatest(0, floor(extract(epoch from now() - r.since) / 86400))::int as age_days
    from raw r join pj on pj.id = r.project_id
  ),
  leveled as (
    select s.*,
           case
             when s.kind = 'hse' and s.severity in ('serious', 'critical') then 'red'
             when s.kind = 'hse' then 'amber'
             when s.age_days >= (select red from cfg) then 'red'
             when s.kind = 'tasks' then 'amber'
             when s.age_days >= (select amber from cfg) then 'amber'
           end as level
    from scored s
  ),
  shown as (select * from leveled where level is not null)
  select jsonb_build_object(
    'total', (select count(*) from shown),
    'red',   (select count(*) from shown where level = 'red'),
    'amber', (select count(*) from shown where level = 'amber'),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
               'kind', kind, 'label', label, 'level', level, 'id', id, 'project_id', project_id,
               'project_code', project_code, 'project_name', project_name, 'ref', ref, 'title', title,
               'status', status, 'severity', severity, 'age_days', age_days, 'count', n)
             order by (level = 'red') desc, age_days desc, project_code)
      from (select * from shown order by (level = 'red') desc, age_days desc, project_code
            limit greatest(1, least(coalesce(p_limit, 20), 100))) l
    ), '[]'::jsonb)
  );
$$;

revoke execute on function public.portfolio_attention(integer, uuid, text) from public, anon;
grant execute on function public.portfolio_attention(integer, uuid, text) to authenticated;
