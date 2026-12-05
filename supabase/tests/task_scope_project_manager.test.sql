-- Task row scoping: the assigned project manager reads tasks without being a project member.
--   psql -v ON_ERROR_STOP=1 -f supabase/tests/task_scope_project_manager.test.sql
-- One transaction, rolled back. "ALL TASK PROJECT MANAGER SCOPE TESTS PASSED" means success.

begin;

create or replace function pg_temp.ok(p_cond boolean, p_label text) returns void language plpgsql as $$
begin
  if p_cond is not true then raise exception 'TEST FAILED [%]', p_label; end if;
  raise notice 'ok   %', p_label;
end $$;
create or replace function pg_temp.as_user(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_user::text, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', p_user::text, true);
end $$;

do $$
declare
  v_ids uuid[]; v_pm uuid; v_other uuid; v_project uuid; v_node uuid; v_task uuid; v_n int;
begin
  select array_agg(id) into v_ids
  from (select p.id from public.profiles p
         where not public.is_admin(p.id)
           and not exists (select 1 from public.departments d where d.department_head = p.id)
         order by p.created_at limit 2) s;
  v_pm := v_ids[1];
  v_other := v_ids[2];
  perform pg_temp.ok(v_pm is not null and v_other is not null, 'two ordinary users exist');

  -- Both get a role that may view tasks, so only the row scope differs.
  insert into public.user_roles (user_id, role_code)
  select u, r.role_code
    from unnest(v_ids) u,
         (select role_code from public.role_permissions
           where module = 'task_management' and action = 'view_task' and view order by role_code desc limit 1) r
  on conflict do nothing;

  insert into public.projects (project_code, project_name, project_type, project_manager_id)
  values ('PMSC-' || substr(gen_random_uuid()::text, 1, 8), 'PM scope test', 'internal', v_pm)
  returning id into v_project;
  delete from public.project_members where project_id = v_project;
  insert into public.wbs_nodes (project_id, node_type, wbs_code, wbs_name)
  values (v_project, 'phase', 'L01', 'Level 1') returning id into v_node;
  insert into public.wbs_tasks (wbs_node_id, project_id, task_code, task_name)
  values (v_node, v_project, 'A-1', 'Blockwork') returning id into v_task;
  insert into public.task_comments (wbs_task_id, author_id, body) values (v_task, v_other, 'Site note');

  perform pg_temp.as_user(v_pm);
  set local role authenticated;
  select count(*) into v_n from public.wbs_tasks where id = v_task;
  perform pg_temp.ok(v_n = 1, 'project manager who is not a member reads the task');
  select count(*) into v_n from public.task_comments where wbs_task_id = v_task;
  perform pg_temp.ok(v_n = 1, 'project manager reads the task comments');
  update public.wbs_tasks set task_name = 'Changed' where id = v_task;
  get diagnostics v_n = row_count;
  perform pg_temp.ok(v_n = 0, 'read access does not let the project manager update the task');
  begin
    insert into public.task_comments (wbs_task_id, author_id, body) values (v_task, v_pm, 'Not allowed');
    v_n := 1;
  exception when insufficient_privilege then v_n := 0;
  end;
  perform pg_temp.ok(v_n = 0, 'read access does not let the project manager add a comment');
  reset role;

  perform pg_temp.as_user(v_other);
  set local role authenticated;
  select count(*) into v_n from public.wbs_tasks where id = v_task;
  perform pg_temp.ok(v_n = 0, 'a user outside the project does not read the task');
  select count(*) into v_n from public.task_comments where wbs_task_id = v_task;
  perform pg_temp.ok(v_n = 0, 'a user outside the project does not read its comments');
  reset role;

  raise notice 'ALL TASK PROJECT MANAGER SCOPE TESTS PASSED';
end $$;

rollback;
