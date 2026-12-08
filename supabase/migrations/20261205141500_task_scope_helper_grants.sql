-- Migration: 20261205141500_task_scope_helper_grants.sql
-- Follow the Planning anon-execute rule (20261103171832) for the task scope
-- helpers added in 20261205141000. They return only the caller's own scope, but
-- no helper should be callable without signing in.

begin;

revoke execute on function public.my_project_ids() from public, anon;
revoke execute on function public.my_managed_department_ids() from public, anon;
grant execute on function public.my_project_ids() to authenticated, service_role;
grant execute on function public.my_managed_department_ids() to authenticated, service_role;

commit;
