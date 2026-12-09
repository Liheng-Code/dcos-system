-- Rolled-back check: Tangkea as Structural (CON) department manager.
-- Exercises the same path the UI uses (set_task_planning / publish / reopen) with
-- Tangkea's real account, and proves a non-manager is blocked.
--
-- Run:
--   docker exec -i supabase_db_dcos-system psql -U postgres -d postgres -v ON_ERROR_STOP=1 -f - < supabase/tests/tangkea_department_manager.test.sql
-- Everything happens inside a transaction and is rolled back; no data is kept.

begin;
create or replace function pg_temp.as_user(u uuid) returns void language plpgsql as $f$
begin perform set_config('request.jwt.claims', json_build_object('sub',u,'role','authenticated')::text, true);
      perform set_config('role','authenticated', true); end $f$;
create or replace function pg_temp.as_db() returns void language plpgsql as $f$
begin perform set_config('role','postgres', true); end $f$;

do $$
declare
  tang uuid; kosal uuid; dept uuid; proj uuid; node uuid; t uuid; plan uuid;
  res jsonb; msg text; v_role text;
begin
  select id into tang  from public.profiles  where email = 'tangkea@dcos.com';
  select id into kosal from public.profiles  where email = 'kosal@dcos.com';
  select id into dept  from public.departments where department_code = 'CON';
  select id into proj  from public.projects  where project_code = 'PRJ-2026-004-PC';
  select w.id into node from public.wbs_nodes w
   where w.project_id = proj and w.wbs_name ilike 'STRUCTURAL WORKS'
   order by w.id limit 1;

  if tang is null or kosal is null or dept is null or proj is null or node is null then
    raise exception 'Tangkea test setup missing rows (tang %, kosal %, dept %, proj %, node %)',
      tang, kosal, dept, proj, node;
  end if;

  -- Give Kosal a role that has plan_team.edit, so the block we assert comes from
  -- department authority (is_department_manager), not a missing permission.
  select rp.role_code into v_role from public.role_permissions rp
   where rp.module = 'task_management' and rp.action = 'plan_team' and rp.edit limit 1;
  insert into public.user_roles(user_id, role_code) values (kosal, v_role) on conflict do nothing;

  insert into public.project_members(project_id, user_id, role_code)
    values (proj, tang, 'L4'), (proj, kosal, 'L6') on conflict do nothing;
  update public.departments set department_head = tang where id = dept;

  insert into public.wbs_tasks(wbs_node_id, project_id, task_code, task_name, status, department_id)
    values (node, proj, 'TEST-SQL-TKG', 'SQL test structural task', 'open', dept)
    returning id into t;

  -- 1. Non-manager (Kosal) is blocked despite plan_team.edit.
  perform pg_temp.as_user(kosal);
  begin perform public.set_task_planning(t, jsonb_build_object('owner_id', kosal)); raise notice 'FAIL non-manager planned task';
  exception when others then get stacked diagnostics msg = message_text; raise notice 'non-manager blocked: OK (%)', msg; end;

  -- 2. Tangkea (CON head) assigns the task to his team member Kosal.
  perform pg_temp.as_user(tang);
  res := public.set_task_planning(t, jsonb_build_object(
    'owner_id', kosal, 'estimated_hours', 16, 'start_date', '2026-11-03', 'end_date', '2026-11-07'));
  raise notice 'Tangkea plans task: % (expect assigned)', res;
  perform pg_temp.as_db();
  raise notice 'owner=kosal %, assigned_by=tang %, est=16 %, audit=% (expect t/t/t/3)',
    (select owner_id = kosal from public.wbs_tasks where id = t),
    (select assigned_by = tang from public.wbs_tasks where id = t),
    (select estimated_hours = 16 from public.wbs_tasks where id = t),
    (select count(*) from public.wbs_audit_log where wbs_task_id = t and user_id = tang);

  -- 3. Planning guards.
  perform pg_temp.as_user(tang);
  begin perform public.set_task_planning(t, jsonb_build_object('reviewer_id', kosal)); raise notice 'FAIL reviewer = owner';
  exception when others then raise notice 'reviewer = owner blocked: OK'; end;
  begin perform public.set_task_planning(t, jsonb_build_object('end_date', '2026-10-01')); raise notice 'FAIL finish before start';
  exception when others then raise notice 'finish before start blocked: OK'; end;

  -- 4. Publish / reopen: Kosal blocked, Tangkea allowed (plan pre-approved since L4 lacks approve_task).
  perform pg_temp.as_db();
  insert into public.weekly_plans(project_id, department_id, week_start_date, title, status, created_by)
    values (proj, dept, '2026-11-02', 'TKG TEST', 'approved', tang) returning id into plan;
  insert into public.weekly_plan_tasks(weekly_plan_id, wbs_task_id, responsible_id, target_progress)
    values (plan, t, kosal, 10);

  perform pg_temp.as_user(kosal);
  begin perform public.publish_team_plan(plan); raise notice 'FAIL non-manager published';
  exception when others then get stacked diagnostics msg = message_text; raise notice 'non-manager publish blocked: OK (%)', msg; end;

  perform pg_temp.as_user(tang);
  res := public.publish_team_plan(plan);
  raise notice 'Tangkea publishes: %', res;
  begin perform public.set_task_planning(t, jsonb_build_object('estimated_hours', 20)); raise notice 'FAIL plan change on published task';
  exception when others then raise notice 'planning a published task blocked: OK'; end;
  perform public.reopen_team_plan(plan, 'Tangkea reopens plan');
  res := public.set_task_planning(t, jsonb_build_object('estimated_hours', 20));
  raise notice 'after reopen planning works: %', res;
end $$;
rollback;
