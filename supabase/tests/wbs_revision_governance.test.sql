-- WBS revision governance integration checks.
-- Run against the local Supabase database only. The migration and all fixtures
-- execute in one transaction and are rolled back at the end.
--
-- From the repository root:
--   docker exec -i supabase_db_dcos-system psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q < supabase/tests/wbs_revision_governance.test.sql

\set ON_ERROR_STOP 1
begin;
-- 20261205000001_wbs_approval_revision_governance.sql is already applied (it is not re-runnable), so it is not loaded here.

\o /dev/null
create temp table _wbs_results (check_name text, ok boolean, detail text) on commit drop;

create function pg_temp.as_user(p_user uuid, p_sql text)
returns text language plpgsql as $$
declare v_result text;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  execute p_sql into v_result;
  execute 'reset role';
  return coalesce('ok ' || v_result, 'ok');
exception when others then
  execute 'reset role';
  return 'ERR ' || sqlerrm;
end $$;

create function pg_temp.expect(p_name text, p_ok boolean, p_detail text default null)
returns void language sql as $$
  insert into _wbs_results (check_name, ok, detail)
  values (p_name, coalesce(p_ok, false), p_detail);
$$;

create function pg_temp.allowed(p_name text, p_result text)
returns void language sql as $$
  select pg_temp.expect(p_name, p_result like 'ok%', p_result);
$$;

create function pg_temp.blocked(p_name text, p_result text)
returns void language sql as $$
  select pg_temp.expect(p_name, p_result like 'ERR%', p_result);
$$;

create function pg_temp.rename_revision_node(p_revision uuid, p_node uuid, p_name text)
returns text language plpgsql as $$
declare v_snapshot jsonb; v_index integer;
begin
  select proposed_snapshot into v_snapshot
  from public.wbs_revisions where id = p_revision;
  select (entry.ordinality - 1)::integer into v_index
  from jsonb_array_elements(v_snapshot -> 'nodes') with ordinality entry(value, ordinality)
  where entry.value ->> 'id' = p_node::text;
  if v_index is null then raise exception 'Fixture node is missing from amendment'; end if;
  v_snapshot := jsonb_set(
    v_snapshot,
    array['nodes', v_index::text, 'wbs_name'],
    to_jsonb(p_name),
    false
  );
  perform public.wbs_revision_save_draft(p_revision, v_snapshot);
  return 'saved';
end $$;

create function pg_temp.set_revision_node_code(p_revision uuid, p_node uuid, p_code text)
returns text language plpgsql as $$
declare v_snapshot jsonb; v_index integer;
begin
  select proposed_snapshot into v_snapshot
  from public.wbs_revisions where id = p_revision;
  select (entry.ordinality - 1)::integer into v_index
  from jsonb_array_elements(v_snapshot -> 'nodes') with ordinality entry(value, ordinality)
  where entry.value ->> 'id' = p_node::text;
  if v_index is null then raise exception 'Fixture node is missing from amendment'; end if;
  v_snapshot := jsonb_set(
    v_snapshot,
    array['nodes', v_index::text, 'wbs_code'],
    to_jsonb(p_code),
    false
  );
  perform public.wbs_revision_save_draft(p_revision, v_snapshot);
  return 'saved';
end $$;

create function pg_temp.remove_revision_node(p_revision uuid, p_node uuid)
returns text language plpgsql as $$
declare v_snapshot jsonb;
begin
  select jsonb_set(
    proposed_snapshot,
    '{nodes}',
    coalesce((
      select jsonb_agg(entry.value)
      from jsonb_array_elements(proposed_snapshot -> 'nodes') entry(value)
      where entry.value ->> 'id' <> p_node::text
    ), '[]'::jsonb),
    false
  )
  into v_snapshot
  from public.wbs_revisions
  where id = p_revision;
  perform public.wbs_revision_save_draft(p_revision, v_snapshot);
  return 'saved';
end $$;

create function pg_temp.submit_revision(p_revision uuid)
returns text language plpgsql as $$
begin
  perform public.wbs_revision_submit(p_revision);
  return 'submitted';
end $$;

create function pg_temp.decide_revision(p_revision uuid, p_decision text, p_comment text default null)
returns text language plpgsql as $$
begin
  perform public.wbs_revision_decide(p_revision, p_decision, p_comment);
  return 'decided';
end $$;

\set planner  71be9de5-2de7-49c5-af52-28f6d3b857e5
\set engineer dadc8b39-f81a-427f-975e-c0191c234835
\set admin    0b268e83-4c22-4f79-bf75-06154a7d496c

insert into public.wbs_revision_approvers (user_id, assigned_by)
values (:'admin', :'admin')
on conflict (user_id) do update set active = true;

insert into public.projects (project_code, project_name, project_type, start_date, project_manager_id)
values ('TST-WBS-GOV', 'WBS governance fixture', 'awarded', current_date, :'planner')
returning id as project_id \gset
insert into public.project_members (project_id, user_id)
values (:'project_id', :'planner'), (:'project_id', :'engineer')
on conflict do nothing;
insert into public.plan_schedule_settings (project_id, progress_review_enabled)
values (:'project_id', false)
on conflict (project_id) do update set progress_review_enabled = false;

insert into public.wbs_nodes (project_id, node_type, wbs_code, wbs_name, sort_order)
values (:'project_id', 'task_group', 'GOV-01', 'Governance work package', 10)
returning id as node_with_task \gset
insert into public.wbs_nodes (project_id, node_type, wbs_code, wbs_name, sort_order)
values (:'project_id', 'task_group', 'GOV-02', 'Retained work package', 20)
returning id as retained_node \gset
insert into public.wbs_tasks (
  project_id, wbs_node_id, task_code, task_name, start_date, end_date, duration_days, duration_unit
)
values (
  :'project_id', :'node_with_task', 'GOV-T01', 'Execution task',
  current_date, current_date + 1, 2, 'wd'
)
returning id as task_id \gset

-- A legacy per-node lock must no longer prevent execution updates.
update public.wbs_nodes set is_locked = true where id = :'node_with_task';
select pg_temp.allowed(
  'Task execution remains editable beneath a legacy locked WBS node',
  pg_temp.as_user(:'planner', format(
    'update public.wbs_tasks set progress = 20 where id = %L returning id',
    :'task_id'
  ))
);

select pg_temp.as_user(:'planner', format(
  'select public.wbs_initial_revision_submit(%L, %L)',
  :'project_id', 'Initial WBS baseline review'
)) as initial_submit \gset
select id as initial_revision
from public.wbs_revisions
where project_id = :'project_id' and revision_type = 'initial'
order by created_at desc limit 1 \gset

select pg_temp.expect(
  'Initial WBS submission notifies designated approvers',
  exists (
    select 1 from public.task_alerts
    where project_id = :'project_id'
      and recipient_id = :'admin'
      and actor_id = :'planner'
      and alert_type = 'wbs_revision_submitted'
  )
);
select pg_temp.blocked(
  'Unassigned user cannot approve a WBS revision',
  pg_temp.as_user(:'engineer', format(
    'select pg_temp.decide_revision(%L, %L, null)',
    :'initial_revision', 'approve'
  ))
);
select pg_temp.blocked(
  'Submitted WBS structure cannot be edited directly',
  pg_temp.as_user(:'planner', format(
    'update public.wbs_nodes set wbs_name = %L where id = %L returning id',
    'Bypass attempt', :'node_with_task'
  ))
);
select pg_temp.allowed(
  'Designated full-access approver approves initial baseline',
  pg_temp.as_user(:'admin', format(
    'select pg_temp.decide_revision(%L, %L, null)',
    :'initial_revision', 'approve'
  ))
);

select pg_temp.blocked(
  'Approved WBS structure is immutable to project editors',
  pg_temp.as_user(:'planner', format(
    'update public.wbs_nodes set wbs_name = %L where id = %L returning id',
    'Direct change attempt', :'node_with_task'
  ))
);
select pg_temp.allowed(
  'Operational WBS status remains editable after approval',
  pg_temp.as_user(:'planner', format(
    'update public.wbs_nodes set status = %L where id = %L returning id',
    'on_hold', :'node_with_task'
  ))
);
select pg_temp.allowed(
  'Task execution remains editable after WBS approval',
  pg_temp.as_user(:'planner', format(
    'update public.wbs_tasks set progress = 45 where id = %L returning id',
    :'task_id'
  ))
);

select pg_temp.as_user(:'planner', format(
  'select public.wbs_amendment_create(%L, %L)',
  :'project_id', 'Update package name'
)) as amendment_create \gset
select id as amendment_revision
from public.wbs_revisions
where project_id = :'project_id' and status = 'draft'
order by created_at desc limit 1 \gset

select pg_temp.as_user(:'planner', format(
  'select pg_temp.rename_revision_node(%L, %L, %L)',
  :'amendment_revision', :'node_with_task', 'Revised work package'
));
select pg_temp.expect(
  'Amendment draft leaves active WBS untouched',
  (select wbs_name from public.wbs_nodes where id = :'node_with_task') = 'Governance work package'
);
select pg_temp.allowed(
  'Project editor submits an amendment draft',
  pg_temp.as_user(:'planner', format(
    'select pg_temp.submit_revision(%L)',
    :'amendment_revision'
  ))
);
select pg_temp.allowed(
  'Approver atomically applies amendment as revision 2',
  pg_temp.as_user(:'admin', format(
    'select pg_temp.decide_revision(%L, %L, %L)',
    :'amendment_revision', 'approve', 'Reviewed and approved'
  ))
);
select pg_temp.expect(
  'Approved amendment notifies project members',
  exists (
    select 1 from public.task_alerts
    where project_id = :'project_id'
      and recipient_id = :'planner'
      and actor_id = :'admin'
      and alert_type = 'wbs_revision_decided'
  )
);
select pg_temp.expect(
  'Approved amendment updates live WBS and active revision pointer',
  (select wbs_name from public.wbs_nodes where id = :'node_with_task') = 'Revised work package'
  and (select active_revision_number from public.wbs_project_governance where project_id = :'project_id') = 2
);
select pg_temp.expect(
  'Amendment approval preserves linked execution tasks',
  exists (select 1 from public.wbs_tasks where id = :'task_id' and wbs_node_id = :'node_with_task')
);

select pg_temp.as_user(:'planner', format(
  'select public.wbs_amendment_create(%L, %L)',
  :'project_id', 'Swap sibling WBS codes'
)) as code_swap_create \gset
select id as code_swap_revision
from public.wbs_revisions
where project_id = :'project_id' and status = 'draft'
order by created_at desc limit 1 \gset
select pg_temp.as_user(:'planner', format(
  'select pg_temp.set_revision_node_code(%L, %L, %L)',
  :'code_swap_revision', :'node_with_task', 'GOV-02'
));
select pg_temp.as_user(:'planner', format(
  'select pg_temp.set_revision_node_code(%L, %L, %L)',
  :'code_swap_revision', :'retained_node', 'GOV-01'
));
select pg_temp.allowed(
  'Project editor submits an amendment that swaps sibling WBS codes',
  pg_temp.as_user(:'planner', format(
    'select pg_temp.submit_revision(%L)',
    :'code_swap_revision'
  ))
);
select pg_temp.allowed(
  'Approver atomically applies sibling WBS code swap',
  pg_temp.as_user(:'admin', format(
    'select pg_temp.decide_revision(%L, %L, null)',
    :'code_swap_revision', 'approve'
  ))
);
select pg_temp.expect(
  'Sibling WBS codes are swapped and active revision advances',
  (select wbs_code from public.wbs_nodes where id = :'node_with_task') = 'GOV-02'
  and (select wbs_code from public.wbs_nodes where id = :'retained_node') = 'GOV-01'
  and (select active_revision_number from public.wbs_project_governance where project_id = :'project_id') = 3
);

select pg_temp.as_user(:'planner', format(
  'select public.wbs_amendment_create(%L, %L)',
  :'project_id', 'Remove referenced work package'
)) as removal_create \gset
select id as removal_revision
from public.wbs_revisions
where project_id = :'project_id' and status = 'draft'
order by created_at desc limit 1 \gset
select pg_temp.as_user(:'planner', format(
  'select pg_temp.remove_revision_node(%L, %L)',
  :'removal_revision', :'node_with_task'
));
select pg_temp.allowed(
  'Project editor submits a node-removal amendment',
  pg_temp.as_user(:'planner', format(
    'select pg_temp.submit_revision(%L)',
    :'removal_revision'
  ))
);
select pg_temp.blocked(
  'Amendment cannot cascade-delete a node referenced by execution tasks',
  pg_temp.as_user(:'admin', format(
    'select pg_temp.decide_revision(%L, %L, null)',
    :'removal_revision', 'approve'
  ))
);
select pg_temp.expect(
  'Rejected destructive apply leaves task and active revision intact',
  exists (select 1 from public.wbs_tasks where id = :'task_id')
  and (select active_revision_number from public.wbs_project_governance where project_id = :'project_id') = 3
);
select pg_temp.allowed(
  'Approver can reject a WBS amendment with a reason',
  pg_temp.as_user(:'admin', format(
    'select pg_temp.decide_revision(%L, %L, %L)',
    :'removal_revision', 'reject', 'Keep the referenced node'
  ))
);
select pg_temp.expect(
  'Rejected WBS amendment notifies its requester',
  exists (
    select 1 from public.task_alerts
    where project_id = :'project_id'
      and recipient_id = :'planner'
      and actor_id = :'admin'
      and alert_type = 'wbs_revision_decided'
      and body like '%rejected%'
  )
);

insert into public.projects (project_code, project_name, project_type, start_date)
values ('TST-WBS-SELF', 'WBS self-approval fixture', 'awarded', current_date)
returning id as self_project \gset
insert into public.wbs_nodes (project_id, node_type, wbs_code, wbs_name, sort_order)
values (:'self_project', 'task_group', 'SELF-01', 'Self approval package', 10);
select pg_temp.as_user(:'admin', format(
  'select public.wbs_initial_revision_submit(%L, %L)',
  :'self_project', 'Initial review'
)) as self_submit \gset
select id as self_revision
from public.wbs_revisions
where project_id = :'self_project' and status = 'submitted' \gset
select pg_temp.blocked(
  'Revision submitter cannot approve their own WBS',
  pg_temp.as_user(:'admin', format(
    'select pg_temp.decide_revision(%L, %L, null)',
    :'self_revision', 'approve'
  ))
);

\o
select check_name, case when ok then 'PASS' else 'FAIL' end as result, detail
from _wbs_results order by check_name;
select count(*) filter (where not ok) as failures,
       count(*) as checks
from _wbs_results \gset
\if :failures
  \echo 'WBS revision governance checks failed:' :failures 'of' :checks
  rollback;
  \quit 1
\else
  \echo 'WBS revision governance checks passed:' :checks 'checks'
  rollback;
\endif
