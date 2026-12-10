-- HR officers add and edit employees; the HR Manager's fields stay with the manager.
--   docker exec -i supabase_db_dcos-system psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/hr_officer_roles.test.sql
begin;

create temp table t_who (k text primary key, id uuid) on commit drop;
insert into t_who select k, gen_random_uuid() from unnest(array['staff','officer','manager']) k;
grant select on t_who to authenticated;

create function pg_temp.who(p text) returns uuid language sql as $$ select id from t_who where k = p $$;
create function pg_temp.sign_in(p text) returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object('sub', pg_temp.who(p), 'role', 'authenticated')::text, true);
  select set_config('request.jwt.claim.sub', pg_temp.who(p)::text, true);
$$;

insert into auth.users (id, instance_id, aud, role, email)
select id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', k || '@officer.test' from t_who;
insert into public.profiles (id, email, full_name, status)
select id, k || '@officer.test', 'Officer test ' || k, 'active' from t_who
on conflict (id) do update set status = 'active';
update public.profiles set role = 'viewer', report_to = '' where id in (select id from t_who);
delete from public.user_roles where user_id in (select id from t_who);
insert into public.user_roles (user_id, role_code) values (pg_temp.who('officer'), 'HR'), (pg_temp.who('manager'), 'HR_Manager');

create function pg_temp.expect(label text, p_sql text, allowed boolean) returns void language plpgsql as $$
declare n int; ok boolean;
begin
  begin
    execute p_sql;
    get diagnostics n = row_count;
    ok := n > 0;
  exception when insufficient_privilege then
    ok := false;
  end;
  if ok is distinct from allowed then raise exception 'FAIL %', label; end if;
  raise notice 'PASS %', label;
end $$;

create function pg_temp.set_staff(p_set text) returns text language sql as $$
  select format('update public.profiles set %s where id = %L', p_set, pg_temp.who('staff'));
$$;

select pg_temp.sign_in('officer');
set local role authenticated;
select pg_temp.expect('officer edits a job record', pg_temp.set_staff($$job_title = 'Engineer', join_date = '2024-01-01', grade = 'G1', national_id_number = '1', report_to = null$$), true);
select pg_temp.expect('officer cannot change the line manager', pg_temp.set_staff(format('report_to = %L', pg_temp.who('manager'))), false);
select pg_temp.expect('officer cannot change status', pg_temp.set_staff($$status = 'resigned'$$), false);
select pg_temp.expect('officer cannot change level', pg_temp.set_staff($$level = 'HR_Manager'$$), false);
select pg_temp.expect('officer cannot grant system access', pg_temp.set_staff($$role = 'admin'$$), false);
select pg_temp.expect('officer cannot change their own job record', format('update public.profiles set grade = ''G9'' where id = %L', pg_temp.who('officer')), false);
select pg_temp.expect('officer cannot add a department', $$insert into public.departments (department_code, department_name) values ('ZZ', 'Test')$$, false);
reset role;

select pg_temp.sign_in('manager');
set local role authenticated;
select pg_temp.expect('manager changes line manager and status', pg_temp.set_staff(format('report_to = %L, status = ''suspended''', pg_temp.who('manager'))), true);
select pg_temp.expect('manager adds a department', $$insert into public.departments (department_code, department_name) values ('ZZ', 'Test')$$, true);
reset role;

select pg_temp.sign_in('staff');
set local role authenticated;
select pg_temp.expect('employee cannot change their job record', pg_temp.set_staff($$grade = 'G5'$$), false);
reset role;

rollback;
