-- Tangkea department-manager fixture (LOCAL ONLY — never run against production).
--
-- Makes Tangkea the head of the CON (Construction) department, links his profile
-- to CON, adds his direct report Kosal as a member of an active project, and
-- seeds a few open CON structural tasks so he can plan/assign them to his team.
--
-- Idempotent and re-runnable. Run with:
--   docker exec -i supabase_db_dcos-system psql -U postgres -d postgres -f - < supabase/tests/fixtures/tangkea_manager.fixture.sql
-- Teardown:
--   supabase/tests/fixtures/tangkea_manager.teardown.sql

begin;

-- 1. Tangkea heads the CON department (DB authority for is_department_manager()).
update public.departments d
set department_head = p.id
from public.profiles p
where d.department_code = 'CON'
  and p.email = 'tangkea@dcos.com';

-- 2. Keep Tangkea's profile linked to CON (the FK, which the sync trigger mirrors).
update public.profiles p
set department_id = d.id
from public.departments d
where p.email = 'tangkea@dcos.com'
  and d.department_code = 'CON';

-- 3. Add his direct report Kosal to the target project so he is assignable.
insert into public.project_members (project_id, user_id, role_code)
select pr.id, k.id, 'L6'
from public.projects pr
cross join public.profiles k
where pr.project_code = 'PRJ-2026-004-PC'
  and k.email = 'kosal@dcos.com'
  and not exists (
    select 1 from public.project_members pm
    where pm.project_id = pr.id and pm.user_id = k.id
  );

-- 4. Remove any previous fixture tasks so re-runs stay clean.
delete from public.wbs_tasks where task_code like 'TEST-TKG-%';

-- 5. Seed open, unassigned CON structural tasks to plan and assign.
insert into public.wbs_tasks (
  wbs_node_id, project_id, task_code, task_name, status, department_id, priority, sort_order
)
select n.id, n.project_id, v.task_code, v.task_name, 'open', d.id, 'medium', v.sort_order
from (
  values
    ('TEST-TKG-001', 'Structural - Column Reinforcement', 9001),
    ('TEST-TKG-002', 'Structural - Beam Formwork',        9002),
    ('TEST-TKG-003', 'Structural - Slab Concrete Pour',   9003)
) as v(task_code, task_name, sort_order)
join public.projects pr on pr.project_code = 'PRJ-2026-004-PC'
join public.departments d on d.department_code = 'CON'
join lateral (
  select w.id, w.project_id
  from public.wbs_nodes w
  where w.project_id = pr.id and w.wbs_name ilike 'STRUCTURAL WORKS'
  order by w.id
  limit 1
) n on true;

commit;
