-- Migration: 20261205141000_task_scope_perf_helpers.sql
-- Make the scoped task policies cheap enough for large departments.
--
-- Calling is_project_member() / is_department_manager() once per candidate row
-- cost ~0.2 ms per row in EXPLAIN ANALYZE (about 530 ms for DESIGN's 2,622
-- tasks). Both checks depend only on auth.uid(), so expose them as uncorrelated
-- set-returning helpers: the planner evaluates each set once per statement and
-- the policy reduces to cheap hash lookups plus column comparisons.
--
-- The helpers take no argument on purpose. A helper that accepted a user id and
-- was executable by authenticated would let anyone read another user's project
-- or department scope.

begin;

create or replace function public.my_project_ids()
returns setof uuid
language sql stable security definer set search_path = public
as $$
  select pm.project_id
    from public.project_members pm
   where pm.user_id = auth.uid();
$$;

create or replace function public.my_managed_department_ids()
returns setof uuid
language sql stable security definer set search_path = public
as $$
  with recursive down as (
    select d.id
      from public.departments d
     where d.department_head = auth.uid()
    union
    select d.id
      from public.departments d
      join down on d.parent_id = down.id
  )
  select down.id from down;
$$;

drop policy if exists "wbs_tasks_select_scoped" on public.wbs_tasks;
drop policy if exists "wbs_tasks_insert_scoped" on public.wbs_tasks;
drop policy if exists "wbs_tasks_update_scoped" on public.wbs_tasks;

create policy "wbs_tasks_select_scoped"
  on public.wbs_tasks for select to authenticated
  using (
    owner_id = auth.uid()
    or assignee_id = auth.uid()
    or reviewer_id = auth.uid()
    or approver_id = auth.uid()
    or department_id in (select public.my_managed_department_ids())
    or project_id in (select public.my_project_ids())
    or public.is_admin(auth.uid())
  );

create policy "wbs_tasks_insert_scoped"
  on public.wbs_tasks for insert to authenticated
  with check (
    public.is_wbs_editor(project_id)
    or department_id in (select public.my_managed_department_ids())
    or project_id in (select public.my_project_ids())
    or public.is_admin(auth.uid())
  );

create policy "wbs_tasks_update_scoped"
  on public.wbs_tasks for update to authenticated
  using (
    owner_id = auth.uid()
    or assignee_id = auth.uid()
    or reviewer_id = auth.uid()
    or approver_id = auth.uid()
    or department_id in (select public.my_managed_department_ids())
    or project_id in (select public.my_project_ids())
    or public.is_admin(auth.uid())
  )
  with check (
    owner_id = auth.uid()
    or assignee_id = auth.uid()
    or reviewer_id = auth.uid()
    or approver_id = auth.uid()
    or department_id in (select public.my_managed_department_ids())
    or project_id in (select public.my_project_ids())
    or public.is_admin(auth.uid())
  );

create or replace function public.task_in_scope(p_task uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select public.has_permission('task_management', 'view_task', 'view')
     and exists (
       select 1 from public.wbs_tasks t
        where t.id = p_task
          and (
            t.owner_id = auth.uid()
            or t.assignee_id = auth.uid()
            or t.reviewer_id = auth.uid()
            or t.approver_id = auth.uid()
            or t.department_id in (select public.my_managed_department_ids())
            or t.project_id in (select public.my_project_ids())
            or public.is_admin(auth.uid())
          )
     );
$$;

commit;
