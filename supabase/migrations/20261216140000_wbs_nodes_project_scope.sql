-- G10 (core integration review 00-26-06-19): wbs_nodes was readable by every
-- signed-in user ("using (true)"), so any user could read the structure of any
-- project. Scope reads to the people who have a reason to see that project, in
-- line with wbs_tasks (task scope) and the QS project scope (qs_can).
--
-- A user can read a project's WBS nodes when any of these holds:
--   1. admin, project manager, or project team member (is_wbs_editor);
--   2. owner / assignee / reviewer / approver of a task in the project, or head
--      of a department (or sub-department) that has tasks in it;
--   3. a role assigned on that project (role_assignments scope_type='project');
--   4. a company-wide role that already works across projects on WBS-keyed data:
--      planning schedule, QS BOQ or procurement PR view.
--
-- Write rules are unchanged. SECURITY DEFINER functions (cost feed, BOQ node
-- resolution, the planner) read nodes as the owner and are unaffected.
-- The set is computed once per statement (setof + IN subquery), not per row.

create or replace function public.wbs_visible_project_ids()
returns setof uuid
language sql
stable
security definer
set search_path to 'public'
as $$
  -- 4. company-wide roles (and admins): every project
  select p.id
    from public.projects p
   where public.is_admin(auth.uid())
      or public.has_permission('planning', 'schedule')
      or public.has_permission('procurement', 'pr')
      or public.qs_has_permission('qs', 'boq')
  union
  -- 1. project manager
  select p.id from public.projects p where p.project_manager_id = auth.uid()
  union
  -- 1. team member
  select pm.project_id from public.project_members pm where pm.user_id = auth.uid()
  union
  -- 2. task people and department heads
  select t.project_id
    from public.wbs_tasks t
   where t.project_id is not null
     and (auth.uid() in (t.owner_id, t.assignee_id, t.reviewer_id, t.approver_id)
          or t.department_id in (select public.my_managed_department_ids()))
  union
  -- 3. project-scoped role
  select ra.project_id
    from public.role_assignments ra
   where ra.user_id = auth.uid()
     and ra.scope_type = 'project'
     and ra.project_id is not null
     and ra.valid_from <= public.dcos_today()
     and (ra.valid_to is null or ra.valid_to >= public.dcos_today())
     and ra.revoked_at is null;
$$;

revoke all on function public.wbs_visible_project_ids() from public;
grant execute on function public.wbs_visible_project_ids() to authenticated;

comment on function public.wbs_visible_project_ids() is
  'Projects whose WBS nodes the current user may read (G10). Used by the wbs_nodes select policy.';

drop policy if exists "Authenticated users can view wbs nodes" on public.wbs_nodes;

create policy "Project-scoped users can view wbs nodes"
  on public.wbs_nodes
  for select
  to authenticated
  using (project_id in (select public.wbs_visible_project_ids()));
