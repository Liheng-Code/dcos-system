-- Migration: 20261205150000_task_scope_project_manager_read.sql
-- Phase 4 follow-up: a project's assigned project manager can read its tasks.
--
-- The scoped policies (20261205140000 / 141000) let a project manager create tasks
-- (is_wbs_editor) but not read them unless also listed in project_members. Reports
-- that join wbs_tasks as the viewer (dr_performance, dr_subcontract_measurement)
-- then showed a blank activity name and task code.
--
-- Read access only: SELECT on wbs_tasks and on the task sub-records. task_in_scope()
-- is left unchanged because insert and update policies and task_transition /
-- record_task_progress use it.
--
-- Additive and idempotent.

begin;

-- No argument on purpose: the caller can only ask about their own projects.
create or replace function public.my_managed_project_ids()
returns setof uuid
language sql stable security definer set search_path = public
as $$
  select p.id
    from public.projects p
   where p.project_manager_id = auth.uid();
$$;

create or replace function public.task_in_managed_project(p_task uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select public.has_permission('task_management', 'view_task', 'view')
     and exists (
       select 1
         from public.wbs_tasks t
         join public.projects p on p.id = t.project_id
        where t.id = p_task
          and p.project_manager_id = auth.uid()
     );
$$;

revoke execute on function public.my_managed_project_ids() from public, anon;
revoke execute on function public.task_in_managed_project(uuid) from public, anon;
grant execute on function public.my_managed_project_ids() to authenticated, service_role;
grant execute on function public.task_in_managed_project(uuid) to authenticated, service_role;

drop policy if exists "wbs_tasks_select_project_manager" on public.wbs_tasks;
create policy "wbs_tasks_select_project_manager"
  on public.wbs_tasks for select to authenticated
  using (project_id in (select public.my_managed_project_ids()));

do $$
declare
  v_table text;
begin
  foreach v_table in array array[
    'task_audit_events', 'task_blockers', 'task_comments', 'task_deliverables',
    'task_effort_log', 'task_progress_history', 'task_reviews', 'task_submissions'
  ] loop
    execute format('drop policy if exists %I on public.%I', v_table || '_select_project_manager', v_table);
    execute format(
      'create policy %I on public.%I for select to authenticated using (public.task_in_managed_project(wbs_task_id))',
      v_table || '_select_project_manager', v_table);
  end loop;
end $$;

commit;
