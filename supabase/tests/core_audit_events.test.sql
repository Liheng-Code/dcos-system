-- WP1 Central audit log: database tests.
--   docker exec -i supabase_db_dcos-construction psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/core_audit_events.test.sql
-- One transaction, rolled back. "ALL AUDIT EVENTS TESTS PASSED" means success. Runs on an empty database.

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
-- Act as a signed-in user for auth.uid() while staying the table owner (the trigger is what is tested).
create or replace function pg_temp.sign_in(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', case when p_user is null then '' else jsonb_build_object('sub', p_user::text, 'role', 'authenticated')::text end, true);
  perform set_config('request.jwt.claim.sub', coalesce(p_user::text, ''), true);
end $$;
-- A count as a signed-in user, under row-level security; -1 when refused.
create or replace function pg_temp.count_as(p_user uuid, p_sql text) returns int language plpgsql as $$
declare n int;
begin
  perform pg_temp.sign_in(p_user);
  set local role authenticated;
  begin
    execute p_sql into n;
  exception when insufficient_privilege then
    n := -1;
  end;
  reset role;
  return n;
end $$;
create or replace function pg_temp.events_since(p_mark timestamptz, p_table text) returns int language sql as $$
  select count(*)::int from public.audit_events where occurred_at > p_mark and table_name = p_table
$$;

-- Fixtures: an auditor (L1 Managing Director, holds admin_config.view_audit_logs) and an outsider with no role.
do $$
declare v_auditor uuid := gen_random_uuid(); v_outsider uuid := gen_random_uuid();
begin
  perform pg_temp.sign_in(null);
  insert into auth.users (id, email, aud, role) values
    (v_auditor, 'audit-test-auditor@example.test', 'authenticated', 'authenticated'),
    (v_outsider, 'audit-test-outsider@example.test', 'authenticated', 'authenticated');
  delete from public.user_roles where user_id in (v_auditor, v_outsider);
  update public.profiles set role = 'staff' where id in (v_auditor, v_outsider) and role = 'admin';
  insert into public.user_roles (user_id, role_code) values (v_auditor, 'L1');
  insert into t_ctx values ('auditor', v_auditor), ('outsider', v_outsider);
end $$;

-- 1. Insert, update, delete each write exactly one event with actor, values and record key.
do $$
declare v_mark timestamptz := clock_timestamp(); v_dept uuid; e record;
begin
  perform pg_temp.sign_in(pg_temp.ctx('auditor'));
  insert into public.departments (department_code, department_name) values ('AUD-T', 'Audit test') returning id into v_dept;
  perform pg_temp.ok(pg_temp.events_since(v_mark, 'departments') = 1, 'insert writes one event');
  select * into e from public.audit_events where table_name = 'departments' and occurred_at > v_mark;
  perform pg_temp.ok(e.action = 'insert' and e.record_id = v_dept::text, 'insert event has action and record id');
  perform pg_temp.ok(e.actor_id = pg_temp.ctx('auditor') and e.actor_type = 'user', 'insert event names the signed-in user');
  perform pg_temp.ok(e.old_values is null and e.new_values ->> 'department_name' = 'Audit test', 'insert event holds new values');

  v_mark := clock_timestamp();
  update public.departments set department_name = 'Audit test 2' where id = v_dept;
  select * into e from public.audit_events where table_name = 'departments' and occurred_at > v_mark;
  perform pg_temp.ok(pg_temp.events_since(v_mark, 'departments') = 1, 'update writes one event');
  perform pg_temp.ok(e.old_values ->> 'department_name' = 'Audit test' and e.new_values ->> 'department_name' = 'Audit test 2',
    'update event holds old and new values');
  perform pg_temp.ok(e.changed_fields = array['department_name'], 'update event lists only the changed field');

  v_mark := clock_timestamp();
  update public.departments set department_name = department_name where id = v_dept;
  update public.departments set updated_at = now() + interval '1 second' where id = v_dept;
  perform pg_temp.ok(pg_temp.events_since(v_mark, 'departments') = 0, 'no-change and updated_at-only updates write nothing');

  v_mark := clock_timestamp();
  delete from public.departments where id = v_dept;
  select * into e from public.audit_events where table_name = 'departments' and occurred_at > v_mark;
  perform pg_temp.ok(e.action = 'delete' and e.old_values ->> 'department_code' = 'AUD-T' and e.new_values is null,
    'delete event keeps the deleted row');
end $$;

-- 2. System and AI actors, reason and request id from session settings.
do $$
declare v_mark timestamptz := clock_timestamp(); e record;
begin
  perform pg_temp.sign_in(null);
  insert into public.departments (department_code, department_name) values ('AUD-S', 'System change');
  select * into e from public.audit_events where table_name = 'departments' and occurred_at > v_mark;
  perform pg_temp.ok(e.actor_id is null and e.actor_type = 'system', 'no signed-in user is recorded as system');

  v_mark := clock_timestamp();
  perform pg_temp.sign_in(pg_temp.ctx('auditor'));
  perform set_config('dcos.actor_type', 'ai', true);
  perform set_config('dcos.on_behalf_of', pg_temp.ctx('auditor')::text, true);
  perform set_config('dcos.audit_reason', 'AI draft accepted', true);
  perform set_config('dcos.request_id', 'req-123', true);
  update public.departments set description = 'by AI' where department_code = 'AUD-S';
  select * into e from public.audit_events where table_name = 'departments' and occurred_at > v_mark;
  perform pg_temp.ok(e.actor_type = 'ai' and e.on_behalf_of = pg_temp.ctx('auditor'), 'AI change is marked ai, on behalf of the user');
  perform pg_temp.ok(e.reason = 'AI draft accepted' and e.request_id = 'req-123', 'reason and request id are recorded');
  perform set_config('dcos.actor_type', '', true);
  perform set_config('dcos.on_behalf_of', '', true);
  perform set_config('dcos.audit_reason', '', true);
  perform set_config('dcos.request_id', '', true);
end $$;

-- 3. Composite keys, project link, and profile redaction.
do $$
declare v_mark timestamptz := clock_timestamp(); v_project uuid; e record;
begin
  perform pg_temp.sign_in(pg_temp.ctx('auditor'));
  insert into public.user_roles (user_id, role_code) values (pg_temp.ctx('outsider'), 'L6');
  select * into e from public.audit_events where table_name = 'user_roles' and occurred_at > v_mark;
  perform pg_temp.ok(e.record_id = pg_temp.ctx('outsider')::text || ':L6', 'composite key is joined with ":"');
  delete from public.user_roles where user_id = pg_temp.ctx('outsider');

  insert into public.projects (project_code, project_name, project_type) values ('AUD-' || substr(gen_random_uuid()::text, 1, 8), 'Audit project', 'internal')
  returning id into v_project;
  insert into public.project_members (project_id, user_id) values (v_project, pg_temp.ctx('outsider'));
  perform pg_temp.ok((select project_id from public.audit_events where table_name = 'projects' and occurred_at > v_mark) = v_project,
    'project event carries project_id');
  perform pg_temp.ok((select project_id from public.audit_events where table_name = 'project_members' and occurred_at > v_mark) = v_project,
    'project member event carries project_id');

  v_mark := clock_timestamp();
  update public.profiles set phone = '012 345 678', national_id_number = 'N123' where id = pg_temp.ctx('outsider');
  select * into e from public.audit_events where table_name = 'profiles' and occurred_at > v_mark;
  perform pg_temp.ok(e.new_values ->> 'phone' = '[redacted]' and e.new_values ->> 'national_id_number' = '[redacted]',
    'personal fields are redacted');
  perform pg_temp.ok(e.changed_fields @> array['phone', 'national_id_number'], 'redacted fields are still listed as changed');
  perform pg_temp.ok(e::text not like '%012 345 678%' and e::text not like '%N123%', 'redacted values appear nowhere in the event');

  v_mark := clock_timestamp();
  update public.profiles set last_login_at = now() where id = pg_temp.ctx('outsider');
  perform pg_temp.ok(pg_temp.events_since(v_mark, 'profiles') = 0, 'login-time update writes nothing');
end $$;

-- 4. Append-only for every role.
select pg_temp.expect_error($$update public.audit_events set reason = 'x'$$, 'append-only', 'owner cannot update audit rows');
select pg_temp.expect_error($$delete from public.audit_events$$, 'append-only', 'owner cannot delete audit rows');
select pg_temp.expect_error($$truncate public.audit_events$$, 'append-only', 'owner cannot truncate audit rows');
set local role service_role;
select pg_temp.expect_error($$insert into public.audit_events (table_name, action) values ('x', 'insert')$$, 'permission denied', 'service_role cannot insert');
select pg_temp.expect_error($$update public.audit_events set reason = 'x'$$, 'permission denied', 'service_role cannot update');
select pg_temp.expect_error($$delete from public.audit_events$$, 'permission denied', 'service_role cannot delete');
reset role;

-- 5. Read access: auditor sees events, outsider sees none and cannot write.
select pg_temp.ok(pg_temp.count_as(pg_temp.ctx('auditor'), 'select count(*) from public.audit_events') > 0, 'auditor reads events');
select pg_temp.ok(pg_temp.count_as(pg_temp.ctx('auditor'), 'select count(*) from public.audit_events_v where actor_name is not null') > 0,
  'view shows actor names');
select pg_temp.ok(pg_temp.count_as(pg_temp.ctx('outsider'), 'select count(*) from public.audit_events') = 0, 'outsider reads no events');
select pg_temp.ok(pg_temp.count_as(pg_temp.ctx('outsider'), $$insert into public.audit_events (table_name, action) values ('x', 'insert') returning 1$$) = -1,
  'signed-in user cannot insert');

-- 6. Business events: only server code can log them; the actor cannot be chosen by the caller.
select pg_temp.ok(pg_temp.count_as(pg_temp.ctx('auditor'), $$select 1 from public.audit_log_event('approve', 'x', '1')$$) = -1,
  'browser user cannot call audit_log_event');
do $$
declare v_id uuid; e record;
begin
  perform pg_temp.sign_in(pg_temp.ctx('auditor'));
  v_id := public.audit_log_event('approve', 'procurement_requests', 'PR-1', '{"amount": "1200.00"}'::jsonb);
  select * into e from public.audit_events where id = v_id;
  perform pg_temp.ok(e.action = 'approve' and e.actor_id = pg_temp.ctx('auditor') and e.new_values ->> 'amount' = '1200.00',
    'business event recorded with the signed-in actor');
end $$;
select pg_temp.expect_error($$select public.audit_log_event('delete', 'x', '1')$$, 'not a business event', 'row actions are refused as business events');

do $$ begin raise notice 'ALL AUDIT EVENTS TESTS PASSED'; end $$;

rollback;
