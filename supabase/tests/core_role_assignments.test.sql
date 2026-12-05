-- WP5 Roles and scoped permissions: database tests.
--   docker exec -i supabase_db_dcos-system psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/core_role_assignments.test.sql
-- One transaction, rolled back. "ALL ROLE ASSIGNMENT TESTS PASSED" means success.
-- Uses its own users and two existing projects; changes nothing that stays.

begin;

create temp table t_ctx (k text primary key, v uuid) on commit drop;
grant all on t_ctx to public;

create or replace function pg_temp.ctx(p text) returns uuid language sql as $$ select v from t_ctx where k = p $$;
create or replace function pg_temp.ok(p_cond boolean, p_label text) returns void language plpgsql as $$
begin
  if p_cond is not true then raise exception 'TEST FAILED [%]', p_label; end if;
  raise notice 'ok   %', p_label;
end $$;
create or replace function pg_temp.expect_error(p_sql text, p_like text, p_label text) returns void language plpgsql as $$
begin
  begin execute p_sql;
  exception when others then
    if sqlerrm not ilike '%' || p_like || '%' then raise exception 'TEST FAILED [%]: wrong error: %', p_label, sqlerrm; end if;
    raise notice 'ok   %', p_label; return;
  end;
  raise exception 'TEST FAILED [%]: expected an error containing "%"', p_label, p_like;
end $$;
create or replace function pg_temp.sign_in(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', case when p_user is null then '' else jsonb_build_object('sub', p_user::text, 'role', 'authenticated')::text end, true);
  perform set_config('request.jwt.claim.sub', coalesce(p_user::text, ''), true);
end $$;
-- Run a statement as a signed-in user under RLS; returns rows touched or counted, -1 when refused.
create or replace function pg_temp.as_user(p_user uuid, p_sql text) returns int language plpgsql as $$
declare n int;
begin
  perform pg_temp.sign_in(p_user);
  set local role authenticated;
  begin
    if p_sql ilike 'select%' then execute p_sql into n; else execute p_sql; get diagnostics n = row_count; end if;
  exception when insufficient_privilege or check_violation then
    n := -1;
  end;
  reset role;
  perform pg_temp.sign_in(null);
  return n;
end $$;
-- A permission check as a user.
create or replace function pg_temp.can(p_user uuid, p_module text, p_action text, p_field text, p_project uuid default null, p_dept uuid default null)
returns boolean language plpgsql as $$
declare r boolean;
begin
  perform pg_temp.sign_in(p_user);
  if p_project is null and p_dept is null then
    r := public.has_permission(p_module, p_action, p_field);
  else
    r := public.has_scoped_permission(p_module, p_action, p_field, p_project, p_dept);
  end if;
  perform pg_temp.sign_in(null);
  return r;
end $$;

-- 0. What the migration set up.
select pg_temp.ok((select count(*) from public.roles where code in ('PFM', 'ENG', 'FM', 'VIEW', 'SYSADMIN')) = 5, 'the five new roles exist');
select pg_temp.ok((select name from public.roles where code = 'L6') = 'Employee', 'L6 is labelled Employee');
select pg_temp.ok(not exists (
  select 1 from public.user_roles ur
  where not exists (select 1 from public.role_assignments ra
                    where ra.user_id = ur.user_id and ra.role_code = ur.role_code and ra.scope_type = 'company'
                      and ra.valid_from <= public.dcos_today() and (ra.valid_to is null or ra.valid_to >= public.dcos_today()))
), 'every user_roles row has a company assignment valid today');
select pg_temp.ok(not exists (select 1 from public.role_permissions where role_code = 'SYSADMIN' and (submit or approve or reject)),
  'SYSADMIN holds no submit, approve or reject');
select pg_temp.expect_error($$update public.role_permissions set approve = true where role_code = 'SYSADMIN' and module = 'admin_config' and action = 'manage_users'$$,
  'cannot submit, approve or reject', 'SYSADMIN cannot be given approve');
select pg_temp.ok((select count(*) from pg_policies where qual ~ 'has_scoped_permission' or with_check ~ 'has_scoped_permission') > 100,
  'project policies check project scope');

do $$
declare
  v_sys uuid := gen_random_uuid(); v_qs uuid := gen_random_uuid(); v_pe uuid := gen_random_uuid();
  v_old uuid := gen_random_uuid(); v_hm uuid := gen_random_uuid();
  v_a uuid; v_b uuid; v_dept uuid;
begin
  perform pg_temp.sign_in(null);
  select id into v_a from public.projects order by created_at, id limit 1;
  select id into v_b from public.projects where id <> v_a order by created_at, id limit 1;
  select id into v_dept from public.departments where is_active order by department_code limit 1;
  insert into auth.users (id, email, aud, role) values
    (v_sys, 'wp5-sys@example.test', 'authenticated', 'authenticated'),
    (v_qs,  'wp5-qs@example.test',  'authenticated', 'authenticated'),
    (v_pe,  'wp5-pe@example.test',  'authenticated', 'authenticated'),
    (v_old, 'wp5-old@example.test', 'authenticated', 'authenticated'),
    (v_hm,  'wp5-hm@example.test',  'authenticated', 'authenticated');
  delete from public.user_roles where user_id in (v_sys, v_qs, v_pe, v_old, v_hm);
  delete from public.project_members where user_id in (v_sys, v_qs, v_pe, v_old, v_hm);
  set local dcos.allow_role_assignment_delete = 'on';
  delete from public.role_assignments where user_id in (v_sys, v_qs, v_pe, v_old, v_hm);
  perform set_config('dcos.allow_role_assignment_delete', 'off', true);
  update public.profiles set role = 'viewer', company_id = public.default_company_id() where id in (v_sys, v_qs, v_pe, v_old, v_hm);
  insert into t_ctx values ('sys', v_sys), ('qs', v_qs), ('pe', v_pe), ('old', v_old), ('hm', v_hm), ('a', v_a), ('b', v_b), ('dept', v_dept);
end $$;

-- 1. System Administrator: configures, never approves.
insert into public.role_assignments (user_id, role_code) values (pg_temp.ctx('sys'), 'SYSADMIN');
update public.profiles set role = 'admin' where id = pg_temp.ctx('sys');
select pg_temp.ok(pg_temp.can(pg_temp.ctx('sys'), 'admin_config', 'manage_users', 'configure'), 'SYSADMIN can configure');
select pg_temp.ok(not pg_temp.can(pg_temp.ctx('sys'), 'procurement', 'po', 'approve'), 'an Approve as SYSADMIN is refused');
select pg_temp.ok(not pg_temp.can(pg_temp.ctx('sys'), 'procurement', 'pr', 'submit'), 'a Submit as SYSADMIN is refused');
select pg_temp.ok(pg_temp.can(pg_temp.ctx('sys'), 'procurement', 'pr', 'view'), 'SYSADMIN can still view');

-- 2. Project scope: a QS on project A sees A's requisitions, not B's.
insert into public.role_assignments (user_id, role_code, scope_type, project_id) values (pg_temp.ctx('qs'), 'QS', 'project', pg_temp.ctx('a'));
select pg_temp.ok(exists (select 1 from public.project_members where user_id = pg_temp.ctx('qs') and project_id = pg_temp.ctx('a')),
  'a project role makes the person a project member');
select pg_temp.ok(not exists (select 1 from public.user_roles where user_id = pg_temp.ctx('qs')), 'a project role does not reach user_roles');
select pg_temp.ok(pg_temp.can(pg_temp.ctx('qs'), 'procurement', 'pr', 'view', pg_temp.ctx('a')), 'QS may view requisitions on project A');
select pg_temp.ok(not pg_temp.can(pg_temp.ctx('qs'), 'procurement', 'pr', 'view', pg_temp.ctx('b')), 'QS may not view requisitions on project B');
select pg_temp.ok(not pg_temp.can(pg_temp.ctx('qs'), 'procurement', 'pr', 'view'), 'a project role gives no company-wide permission');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('qs'),
  $$select count(*) from public.procurement_prs where project_id = pg_temp.ctx('b')$$) = 0, 'QS sees zero rows of project B (RLS)');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('qs'),
  $$select count(*) from public.procurement_prs where project_id is distinct from pg_temp.ctx('a')$$) = 0, 'QS sees no requisition outside project A');

-- 3. Project scope with edit: a planning engineer on A edits A's calendars and cannot touch B's.
insert into public.role_assignments (user_id, role_code, scope_type, project_id) values (pg_temp.ctx('pe'), 'PE', 'project', pg_temp.ctx('a'));
insert into public.project_members (project_id, user_id, role_code) values (pg_temp.ctx('b'), pg_temp.ctx('pe'), 'VIEW');
insert into public.role_assignments (user_id, role_code, scope_type, project_id) values (pg_temp.ctx('pe'), 'VIEW', 'project', pg_temp.ctx('b'));
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('pe'),
  $$insert into public.plan_calendars (project_id, name) values (pg_temp.ctx('a'), 'WP5 test calendar A')$$) = 1,
  'planning engineer on A adds a calendar on A');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('pe'),
  $$update public.plan_calendars set hours_per_day = 9 where name = 'WP5 test calendar A'$$) = 1,
  'planning engineer on A edits a calendar on A');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('pe'),
  $$insert into public.plan_calendars (project_id, name) values (pg_temp.ctx('b'), 'WP5 test calendar B')$$) = -1,
  'viewer on B cannot add a calendar on B, though a member');
insert into public.plan_calendars (project_id, name) values (pg_temp.ctx('b'), 'WP5 test calendar B');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('pe'),
  $$update public.plan_calendars set hours_per_day = 9 where name = 'WP5 test calendar B'$$) = 0,
  'viewer on B cannot edit a calendar on B');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('pe'),
  $$select count(*) from public.plan_calendars where name = 'WP5 test calendar B'$$) = 1,
  'viewer on B can see the calendar on B');

-- 4. Dates.
insert into public.role_assignments (user_id, role_code, valid_from, valid_to)
values (pg_temp.ctx('old'), 'QS', public.dcos_today() - 30, public.dcos_today() - 1);
select pg_temp.ok(not pg_temp.can(pg_temp.ctx('old'), 'procurement', 'pr', 'view'), 'an expired assignment gives no access');
select pg_temp.ok(not exists (select 1 from public.user_roles where user_id = pg_temp.ctx('old')), 'an expired assignment is not in user_roles');
insert into public.role_assignments (user_id, role_code, valid_from)
values (pg_temp.ctx('old'), 'QS', public.dcos_today() + 7);
select pg_temp.ok(not pg_temp.can(pg_temp.ctx('old'), 'procurement', 'pr', 'view'), 'an assignment starting next week gives no access yet');
select pg_temp.expect_error($$insert into public.role_assignments (user_id, role_code, valid_from) values (pg_temp.ctx('old'), 'QS', public.dcos_today() + 10)$$,
  'already holds this role', 'overlapping assignments of the same role are refused');
select pg_temp.expect_error($$insert into public.role_assignments (user_id, role_code, valid_from, valid_to) values (pg_temp.ctx('old'), 'PE', public.dcos_today(), public.dcos_today() - 1)$$,
  'role_assignments_dates_check', 'an end date before the start date is refused');

-- 5. The user screen still writes user_roles: it is mirrored.
insert into public.user_roles (user_id, role_code) values (pg_temp.ctx('hm'), 'HR');
select pg_temp.ok(exists (select 1 from public.role_assignments where user_id = pg_temp.ctx('hm') and role_code = 'HR'
  and scope_type = 'company' and valid_to is null and source = 'user_roles'), 'a role given in the user screen becomes a company assignment');
delete from public.user_roles where user_id = pg_temp.ctx('hm') and role_code = 'HR';
select pg_temp.ok(not exists (select 1 from public.role_assignments where user_id = pg_temp.ctx('hm') and role_code = 'HR'
  and (valid_to is null or valid_to >= public.dcos_today()) and revoked_at is null), 'a role removed in the user screen ends the assignment');
select pg_temp.ok(not pg_temp.can(pg_temp.ctx('hm'), 'hr', 'employees', 'view'), 'after removal the role gives no access');

-- 6. Department scope.
insert into public.role_assignments (user_id, role_code, scope_type, department_id) values (pg_temp.ctx('hm'), 'L4', 'department', pg_temp.ctx('dept'));
select pg_temp.ok((select bool_or(pg_temp.can(pg_temp.ctx('hm'), rp.module, rp.action, 'view', null, pg_temp.ctx('dept')))
  from public.role_permissions rp where rp.role_code = 'L4' and rp.view), 'a department manager has permission in their department');
select pg_temp.ok(not (select bool_or(pg_temp.can(pg_temp.ctx('hm'), rp.module, rp.action, 'view', null, gen_random_uuid()))
  from public.role_permissions rp where rp.role_code = 'L4' and rp.view), 'and not in another department');

-- 7. Assignments are kept, and only HR-style administrators may give them.
select pg_temp.expect_error($$delete from public.role_assignments where user_id = pg_temp.ctx('qs')$$,
  'never deleted', 'role assignments are never deleted');
select pg_temp.expect_error($$update public.role_assignments set role_code = 'L1' where user_id = pg_temp.ctx('qs')$$,
  'Only the dates and reason', 'the role of an assignment cannot be changed');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('qs'),
  $$insert into public.role_assignments (user_id, role_code) values (pg_temp.ctx('qs'), 'L1')$$) = -1,
  'a QS cannot give themself a role');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('qs'), $$select count(*) from public.role_assignments$$) = 1,
  'a user sees only their own assignments');
select pg_temp.ok(exists (select 1 from public.audit_events where table_name = 'role_assignments' and action = 'insert'),
  'assignments are in the audit log');

do $$ begin raise notice 'ALL ROLE ASSIGNMENT TESTS PASSED'; end $$;

rollback;
