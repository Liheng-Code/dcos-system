-- WP4 Employee register: database tests.
--   docker exec -i supabase_db_dcos-system psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/core_employee_register.test.sql
-- One transaction, rolled back. "ALL EMPLOYEE TESTS PASSED" means success.
-- Uses its own test company (numbering rule, department, users), so it runs on any database with WP1 to WP4.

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

-- 0. Back-fill on this database: every profile with an employee ID has exactly one employee.
select pg_temp.ok(not exists (
  select 1 from public.profiles p
  where coalesce(p.employee_id, '') <> '' and p.company_id is not null
    and (select count(*) from public.employees e where e.profile_id = p.id) <> 1
), 'every profile with an employee ID has exactly one employee');
select pg_temp.ok(not exists (
  select company_id, employee_no from public.employees group by 1, 2 having count(*) > 1
), 'employee numbers are unique in each company');

do $$
declare v_company uuid; v_dept uuid; v_other uuid; v_hr uuid := gen_random_uuid(); v_staff uuid := gen_random_uuid();
begin
  perform pg_temp.sign_in(null);
  insert into public.companies (name, code) values ('Employee Test Co', 'ETC') returning id into v_company;
  insert into public.companies (name, code) values ('Other Employee Co', 'EOC') returning id into v_other;
  insert into public.numbering_rules (company_id, entity, pattern) values (v_company, 'employee', 'EMP-{NNNN}');
  insert into public.departments (company_id, department_code, department_name) values (v_company, 'ZWP4D', 'Test Dept') returning id into v_dept;
  insert into auth.users (id, email, aud, role) values
    (v_hr, 'emp-test-hr@example.test', 'authenticated', 'authenticated'),
    (v_staff, 'emp-test-staff@example.test', 'authenticated', 'authenticated');
  delete from public.user_roles where user_id in (v_hr, v_staff);
  update public.profiles set role = 'viewer', company_id = v_company where id in (v_hr, v_staff);
  insert into public.user_roles (user_id, role_code) values (v_hr, 'HR_Manager'), (v_staff, 'L6');
  insert into t_ctx values ('company', v_company), ('other', v_other), ('dept', v_dept), ('hr', v_hr), ('staff', v_staff);
end $$;

-- 1. A login that gets an employee ID becomes an employee; HR fields follow the profile.
update public.profiles set employee_id = 'OLD-77', department_id = pg_temp.ctx('dept'), phone = '+855 12 000 111', join_date = '2026-01-05'
where id = pg_temp.ctx('staff');
select pg_temp.ok((select employee_no = 'EMP-0001' and legacy_employee_no = 'OLD-77' and department_id = pg_temp.ctx('dept')
  from public.employees where profile_id = pg_temp.ctx('staff')), 'profile with an employee ID becomes employee EMP-0001');
select pg_temp.ok((select phone from public.employee_private p join public.employees e on e.id = p.employee_id
  where e.profile_id = pg_temp.ctx('staff')) = '+855 12 000 111', 'personal details are copied to employee_private');
update public.profiles set full_name = 'Staff Renamed' where id = pg_temp.ctx('staff');
select pg_temp.ok((select full_name from public.employees where profile_id = pg_temp.ctx('staff')) = 'Staff Renamed',
  'a profile change follows to the employee');
update public.profiles set status = 'resigned' where id = pg_temp.ctx('staff');
select pg_temp.ok((select status = 'left' and end_date is not null from public.employees where profile_id = pg_temp.ctx('staff')),
  'a resigned profile makes the employee left, with an end date');
update public.profiles set status = 'active' where id = pg_temp.ctx('staff');

-- 2. A person can be an employee without a login (HR adds them).
update public.profiles set company_id = pg_temp.ctx('company') where id = pg_temp.ctx('hr');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('hr'),
  $$insert into public.employees (full_name, department_id) values ('Site Worker No Login', pg_temp.ctx('dept'))$$) = 1,
  'HR adds an employee without a login');
select pg_temp.ok((select employee_no = 'EMP-0002' and profile_id is null and company_id = pg_temp.ctx('company')
  from public.employees where full_name = 'Site Worker No Login'), 'the new employee gets the next number and no login');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('hr'),
  $$insert into public.employee_private (employee_id, phone) select id, '+855 10 222 333' from public.employees where full_name = 'Site Worker No Login'$$) = 1,
  'HR records personal details for an employee without a login');

-- 3. Numbers never repeat.
select pg_temp.expect_error($$update public.employees set employee_no = 'EMP-0099' where full_name = 'Site Worker No Login'$$,
  'never changed', 'an employee number is never changed');
select pg_temp.expect_error($$delete from public.employees where full_name = 'Site Worker No Login'$$,
  'never deleted', 'employees are never deleted');
select pg_temp.expect_error($$insert into public.employees (company_id, employee_no, full_name) values (pg_temp.ctx('company'), 'EMP-0001', 'Dup')$$,
  'employees_no_key', 'a used number cannot be given again');
select pg_temp.ok(
  (select count(*) from public.employees where company_id = pg_temp.ctx('company')) = 2, 'two employees in the test company');
insert into public.employees (company_id, full_name) values (pg_temp.ctx('company'), 'Third Person');
select pg_temp.ok((select employee_no from public.employees where full_name = 'Third Person') = 'EMP-0003', 'numbering continues: EMP-0003');

-- 4. Rules.
select pg_temp.expect_error($$update public.employees set status = 'left' where full_name = 'Third Person'$$,
  'employees_left_needs_end_check', 'leaving needs an end date');
select pg_temp.expect_error($$insert into public.employees (company_id, employee_no, full_name, department_id) values (pg_temp.ctx('other'), 'EMP-0001', 'X', pg_temp.ctx('dept'))$$,
  'employee''s company', 'department must be in the employee''s company');
select pg_temp.expect_error($$update public.employees set company_id = pg_temp.ctx('other') where full_name = 'Third Person'$$,
  'another company', 'an employee cannot change company');
update public.employees set manager_employee_id = (select id from public.employees where full_name = 'Site Worker No Login') where full_name = 'Third Person';
select pg_temp.expect_error($$update public.employees set manager_employee_id = (select id from public.employees where full_name = 'Third Person') where full_name = 'Site Worker No Login'$$,
  'reports to them', 'no loops in manager lines');

-- 5. Personal details are for HR only (and the person themself).
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('staff'), $$select count(*) from public.employees where company_id = pg_temp.ctx('company')$$) = 3,
  'everyone signed in reads the register');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('staff'),
  $$select count(*) from public.employee_private p join public.employees e on e.id = p.employee_id where e.company_id = pg_temp.ctx('company')$$) = 1,
  'a non-HR user sees only their own personal details');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('hr'),
  $$select count(*) from public.employee_private p join public.employees e on e.id = p.employee_id where e.company_id = pg_temp.ctx('company')$$) = 2,
  'HR sees everyone''s personal details');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('staff'), $$update public.employee_private set phone = 'x'$$) <= 0,
  'a non-HR user cannot change personal details');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('staff'), $$insert into public.employees (full_name) values ('Sneaky')$$) = -1,
  'a non-HR user cannot add employees');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('hr'),
  $$update public.employee_private set phone = '+855 99 999 999' where employee_id = (select id from public.employees where profile_id = pg_temp.ctx('staff'))$$) = 1,
  'HR changes a phone number');
select pg_temp.ok(exists (
  select 1 from public.audit_events where table_name = 'employee_private' and action = 'update'
    and new_values ->> 'phone' = '[redacted]' and changed_fields @> array['phone']
), 'the audit log shows the change without the number');

do $$ begin raise notice 'ALL EMPLOYEE TESTS PASSED'; end $$;

rollback;
