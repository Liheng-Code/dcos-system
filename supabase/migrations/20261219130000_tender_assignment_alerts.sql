-- Tender assignment alerts: the bell tells people when tender work is given to them, taken from them or re-dated.
--
-- Until now choosing the owner of a tender workstream told nobody. A statement trigger on tender_workstreams writes
-- to task_alerts (the bell), so an alert is sent however the owner is set:
--   * tender_assigned     to the new owner
--   * tender_unassigned   to the previous owner, naming who has the work now
--   * tender_due_changed  to the owner, when only the date changed
-- One statement gives each person one alert that lists all their items (Auto-match by position updates several rows).
-- Nobody is alerted about their own action, and workstreams the tender does not need are ignored.
-- Additive: three alert types, three functions and one trigger.

alter table public.task_alerts drop constraint if exists task_alerts_alert_type_check;
alter table public.task_alerts add constraint task_alerts_alert_type_check check (alert_type = any (array[
  'baseline_set', 'dr_correction_overdue', 'dr_delay_notice', 'dr_info_requested', 'dr_report_approved',
  'dr_report_missing', 'dr_report_returned', 'dr_report_submitted', 'dr_requires_review', 'dr_review_overdue',
  'dr_review_required', 'dr_safety_incident', 'dr_summary_published', 'dr_telegram_migrated', 'dr_telegram_suspended',
  'monthly_report_ready', 'programme_revision_decided', 'programme_revision_submitted', 'progress_review_decided',
  'progress_review_requested', 'schedule_critical_path_changed', 'schedule_float_consumed', 'schedule_overrun',
  'task_approved', 'task_assigned', 'task_assignment_accepted', 'task_assignment_rejected', 'task_overdue',
  'task_progress_updated', 'task_reassigned', 'task_rejected', 'task_submitted', 'plan_published', 'plan_revised',
  'wbs_revision_submitted', 'wbs_revision_decided',
  'tender_assigned', 'tender_unassigned', 'tender_due_changed'
]));

-- Names and pages as in the app (WORKSTREAMS in lib/qs/tender-lifecycle.ts, TENDER_SECTION_GROUPS in project-tabs.ts).
create or replace function public.tender_workstream_info(p_code text, out label text, out section text)
language sql
immutable
set search_path to ''
as $$
  select coalesce(i.label, p_code), coalesce(i.section, 'management')
  from (select 1) one
  left join (values
    ('documents',      'Tender Documents',         'documents'),
    ('technical_arc',  'Technical Review — ARC',   'technical'),
    ('technical_str',  'Technical Review — STR',   'technical'),
    ('technical_mep',  'Technical Review — MEP',   'technical'),
    ('technical_bim',  'Technical Review — BIM',   'technical'),
    ('qs_tendering',   'QS Tendering',             'qs'),
    ('planning',       'Tender Planning',          'planning'),
    ('procurement',    'Procurement',              'procurement'),
    ('commercial',     'Commercial Review',        'commercial'),
    ('risk',           'Risk & Opportunity',       'risk'),
    ('hse_qaqc',       'HSE / QAQC',               'hse-qaqc'),
    ('clarifications', 'Clarifications & Addenda', 'clarifications'),
    ('compilation',    'Tender Compilation',       'compilation')
  ) as i(code, label, section) on i.code = p_code
$$;

create or replace function public.tender_workstream_alert(
  p_tender_id uuid, p_recipient uuid, p_actor uuid, p_type text, p_title text, p_body text, p_section text
)
returns void
language sql
security definer
set search_path to ''
as $$
  insert into public.task_alerts
    (project_id, actor_id, actor_name, recipient_id, alert_type, title, body, task_code, task_name, metadata)
  select p.id, p_actor, (select full_name from public.profiles where id = p_actor), p_recipient, p_type, p_title, p_body,
         p.project_code, p.project_name,
         jsonb_build_object('href', '/dashboard/projects/' || p.project_code || '/' || p_section)
  from public.projects p
  where p.id = public.qs_tender_project(p_tender_id)
    and p_recipient is not null
    and p_recipient is distinct from p_actor;
$$;

-- Internal: only the trigger below writes these alerts.
revoke all on function public.tender_workstream_alert(uuid, uuid, uuid, text, text, text, text) from public, anon, authenticated;

create or replace function public.tender_workstreams_notify()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_actor uuid := auth.uid();
  r record;
begin
  -- New owners. The due date follows the list when it is the same for all, else each item.
  for r in
    select n.tender_id, n.owner_id,
           string_agg(i.label, ', ' order by n.sort_order) as items,
           string_agg(i.label || coalesce(' (due ' || to_char(n.due_date, 'FMDD Mon YYYY') || ')', ''), ', ' order by n.sort_order) as dated_items,
           count(distinct coalesce(n.due_date, 'infinity'::date)) as dates,
           min(n.due_date) as due_date,
           case when count(distinct i.section) = 1 then min(i.section) else 'management' end as section
    from new_rows n
    join old_rows o on o.id = n.id
    cross join lateral public.tender_workstream_info(n.code) i
    where n.required and n.owner_id is not null and n.owner_id is distinct from o.owner_id
    group by n.tender_id, n.owner_id
  loop
    perform public.tender_workstream_alert(r.tender_id, r.owner_id, v_actor, 'tender_assigned',
      'You are assigned to a tender',
      case when r.dates = 1 then r.items || coalesce('. Due ' || to_char(r.due_date, 'FMDD Mon YYYY'), '') else r.dated_items end || '.',
      r.section);
  end loop;

  -- Previous owners.
  for r in
    select n.tender_id, o.owner_id, (select full_name from public.profiles where id = n.owner_id) as new_owner,
           string_agg(i.label, ', ' order by n.sort_order) as items
    from new_rows n
    join old_rows o on o.id = n.id
    cross join lateral public.tender_workstream_info(n.code) i
    where n.required and o.owner_id is not null and n.owner_id is distinct from o.owner_id
    group by n.tender_id, o.owner_id, n.owner_id
  loop
    perform public.tender_workstream_alert(r.tender_id, r.owner_id, v_actor, 'tender_unassigned',
      'Tender work moved from you',
      r.items || case when r.new_owner is null then ': you are no longer the owner.' else ': now with ' || r.new_owner || '.' end,
      'management');
  end loop;

  -- A new date for the same owner.
  for r in
    select n.tender_id, n.owner_id, n.due_date,
           string_agg(i.label, ', ' order by n.sort_order) as items,
           case when count(distinct i.section) = 1 then min(i.section) else 'management' end as section
    from new_rows n
    join old_rows o on o.id = n.id
    cross join lateral public.tender_workstream_info(n.code) i
    where n.required and n.owner_id is not null and n.owner_id = o.owner_id and n.due_date is distinct from o.due_date
    group by n.tender_id, n.owner_id, n.due_date
  loop
    perform public.tender_workstream_alert(r.tender_id, r.owner_id, v_actor, 'tender_due_changed',
      'Tender due date changed',
      r.items || case when r.due_date is null then ': no due date now.' else ': now due ' || to_char(r.due_date, 'FMDD Mon YYYY') || '.' end,
      r.section);
  end loop;
  return null;
end;
$$;

revoke all on function public.tender_workstreams_notify() from public, anon, authenticated;

drop trigger if exists tender_workstreams_notify on public.tender_workstreams;
create trigger tender_workstreams_notify
  after update on public.tender_workstreams
  referencing old table as old_rows new table as new_rows
  for each statement execute function public.tender_workstreams_notify();
