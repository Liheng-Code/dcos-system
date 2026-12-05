-- Migration: 20261205140000_wbs_tasks_rls_scoping.sql
-- Phase 4: scope wbs_tasks row access to the people and departments that own the work.
--
-- Before this migration every authenticated user could SELECT, INSERT and UPDATE
-- every task (policies `using (true)` / `with check (true)`). That let the Team
-- Monitor — and any direct PostgREST call — read tasks from other departments.
-- This replaces the three open policies with a union of legitimate scopes:
--   * project members (project_members, kept in sync by ensure_project_member)
--   * the task's owner, assignee, reviewer or approver
--   * managers of the executing department or any ancestor department
-- Admins are covered because is_project_member() and is_department_manager()
-- both return true for is_admin(). DELETE keeps its existing admin / delete_task
-- policies; those were already restricted.
--
-- Additive and idempotent: drops the named policies if present, then recreates.

begin;

drop policy if exists "Authenticated users can view wbs_tasks" on public.wbs_tasks;
drop policy if exists "Authenticated users can manage wbs_tasks" on public.wbs_tasks;
drop policy if exists "Authenticated users can update wbs_tasks" on public.wbs_tasks;

create policy "wbs_tasks_select_scoped"
  on public.wbs_tasks for select to authenticated
  using (
    public.is_project_member(project_id)
    or owner_id = auth.uid()
    or assignee_id = auth.uid()
    or reviewer_id = auth.uid()
    or approver_id = auth.uid()
    or public.is_department_manager(department_id)
  );

create policy "wbs_tasks_insert_scoped"
  on public.wbs_tasks for insert to authenticated
  with check (
    public.is_project_member(project_id)
    or public.is_wbs_editor(project_id)
    or public.is_department_manager(department_id)
  );

create policy "wbs_tasks_update_scoped"
  on public.wbs_tasks for update to authenticated
  using (
    public.is_project_member(project_id)
    or owner_id = auth.uid()
    or assignee_id = auth.uid()
    or reviewer_id = auth.uid()
    or approver_id = auth.uid()
    or public.is_department_manager(department_id)
  )
  with check (
    public.is_project_member(project_id)
    or owner_id = auth.uid()
    or assignee_id = auth.uid()
    or reviewer_id = auth.uid()
    or approver_id = auth.uid()
    or public.is_department_manager(department_id)
  );

commit;
