-- Teardown for supabase/tests/fixtures/tangkea_manager.fixture.sql (LOCAL ONLY).
-- Removes the seeded tasks, the Kosal project membership, and the CON head link.

begin;

delete from public.wbs_tasks where task_code like 'TEST-TKG-%';

delete from public.project_members pm
using public.projects pr, public.profiles k
where pm.project_id = pr.id
  and pm.user_id = k.id
  and pr.project_code = 'PRJ-2026-004-PC'
  and k.email = 'kosal@dcos.com';

update public.departments
set department_head = null
where department_code = 'CON'
  and department_head = (select id from public.profiles where email = 'tangkea@dcos.com');

commit;
