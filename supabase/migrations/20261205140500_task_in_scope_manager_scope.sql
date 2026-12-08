-- Migration: 20261205140500_task_in_scope_manager_scope.sql
-- Phase 4 follow-up: align task_in_scope() with the scoped wbs_tasks SELECT policy.
--
-- 20261205140000_wbs_tasks_rls_scoping.sql lets department managers read the
-- tasks in their department subtree, but task_in_scope() still required project
-- membership. As a result the task sub-tables (reviews, blockers, comments,
-- deliverables, progress history, ...) stayed invisible to managers who are not
-- project members, so the Team Monitor showed the task but not its history.
--
-- Keep the existing view_task requirement and add the same row-level scopes used
-- on wbs_tasks: project member, task participant, or department manager.

begin;

create or replace function public.task_in_scope(p_task uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select public.has_permission('task_management', 'view_task', 'view')
     and exists (
       select 1 from public.wbs_tasks t
        where t.id = p_task
          and (
            public.is_project_member(t.project_id)
            or t.owner_id = auth.uid()
            or t.assignee_id = auth.uid()
            or t.reviewer_id = auth.uid()
            or t.approver_id = auth.uid()
            or public.is_department_manager(t.department_id)
          )
     );
$$;

commit;
