-- Attendance setup is for HR administrators; HR officers read attendance but change nothing.
--   docker exec -i supabase_db_dcos-system psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/hr_attendance_access.test.sql
-- Builds its own users and rolls everything back.
begin;

create temp table t_who (k text primary key, id uuid) on commit drop;
insert into t_who select k, gen_random_uuid() from unnest(array['staff','officer','manager','other']) k;
grant select on t_who to authenticated;

create function pg_temp.who(p text) returns uuid language sql as $$ select id from t_who where k = p $$;
create function pg_temp.sign_in(p text) returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object('sub', pg_temp.who(p), 'role', 'authenticated')::text, true);
  select set_config('request.jwt.claim.sub', pg_temp.who(p)::text, true);
$$;

insert into auth.users (id, instance_id, aud, role, email)
select id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', k || '@attendance.test' from t_who;
insert into public.profiles (id, email, full_name, status)
select id, k || '@attendance.test', 'Attendance ' || k, 'active' from t_who
on conflict (id) do update set status = 'active';
update public.profiles set role = 'viewer' where id in (select id from t_who);
delete from public.user_roles where user_id in (select id from t_who);
insert into public.user_roles (user_id, role_code) values (pg_temp.who('officer'), 'HR'), (pg_temp.who('manager'), 'HR_Manager');
insert into public.attendance_records (employee_id, attendance_date, attendance_type)
values (pg_temp.who('other'), '2031-03-03', 'PRESENT');

-- Whether the signed-in user can add a shift, record attendance for someone else and log it.
create function pg_temp.can_manage() returns boolean language plpgsql as $$
declare v_type text := (select shift_type from public.work_shifts limit 1);
begin
  insert into public.work_shifts (name, shift_type, start_time, end_time) values ('test', v_type, '08:00', '17:00');
  insert into public.attendance_records (employee_id, attendance_date, attendance_type)
  values (pg_temp.who('other'), '2031-03-04', 'PRESENT');
  insert into public.attendance_logs (employee_id, log_type, method) values (pg_temp.who('other'), 'check_in', 'manual');
  return true;
exception when insufficient_privilege then
  return false;
end $$;

create function pg_temp.expect(p text, manages boolean, reads boolean) returns void language plpgsql as $$
begin
  if pg_temp.can_manage() is distinct from manages then raise exception 'FAIL % manage: expected %', p, manages; end if;
  if exists (select 1 from public.attendance_records where employee_id = pg_temp.who('other') and attendance_date = '2031-03-03') is distinct from reads then
    raise exception 'FAIL % read others: expected %', p, reads;
  end if;
  raise notice 'PASS %: manages %, reads others %', p, manages, reads;
end $$;

select pg_temp.sign_in('staff');
set local role authenticated;
select pg_temp.expect('staff', false, false);
reset role;

select pg_temp.sign_in('officer');
set local role authenticated;
select pg_temp.expect('officer', false, true);
reset role;

select pg_temp.sign_in('manager');
set local role authenticated;
select pg_temp.expect('manager', true, true);
reset role;

rollback;
