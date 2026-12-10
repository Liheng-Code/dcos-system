-- An employee changes only their own personal details; HR changes the job record.
--   docker exec -i supabase_db_dcos-system psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/profile_self_edit_lock.test.sql
-- Builds its own users and rolls everything back.
begin;

create temp table t_who (k text primary key, id uuid) on commit drop;
insert into t_who select k, gen_random_uuid() from unnest(array['staff','boss','hr']) k;
grant select on t_who to authenticated;

create function pg_temp.who(p text) returns uuid language sql as $$ select id from t_who where k = p $$;
create function pg_temp.sign_in(p text) returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object('sub', pg_temp.who(p), 'role', 'authenticated')::text, true);
  select set_config('request.jwt.claim.sub', pg_temp.who(p)::text, true);
$$;

insert into auth.users (id, instance_id, aud, role, email)
select id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', k || '@lock.test' from t_who;
insert into public.profiles (id, email, full_name, status)
select id, k || '@lock.test', 'Lock ' || k, 'active' from t_who
on conflict (id) do update set status = 'active';
update public.profiles set role = 'viewer', report_to = pg_temp.who('boss')::text where id = pg_temp.who('staff');
delete from public.user_roles where user_id in (select id from t_who);
insert into public.user_roles (user_id, role_code) values (pg_temp.who('hr'), 'HR_Manager');

-- True when the signed-in user may apply this assignment to the staff member's profile.
create function pg_temp.may_set(p_set text) returns boolean language plpgsql as $$
declare n int;
begin
  execute format('update public.profiles set %s where id = %L', p_set, pg_temp.who('staff'));
  get diagnostics n = row_count;
  return n = 1;
exception when insufficient_privilege then
  return false;
end $$;

create function pg_temp.expect(p text, p_set text, allowed boolean) returns void language plpgsql as $$
begin
  if pg_temp.may_set(p_set) is distinct from allowed then
    raise exception 'FAIL % set %: expected %', p, p_set, allowed;
  end if;
  raise notice 'PASS % set %: %', p, p_set, case when allowed then 'allowed' else 'refused' end;
end $$;

select pg_temp.sign_in('staff');
set local role authenticated;
select pg_temp.expect('employee', $$phone = '012', current_address = 'Phnom Penh', emergency_contact_name = 'Mum'$$, true);
select pg_temp.expect('employee', $$notification_preferences = '{"email":false}'$$, true);
select pg_temp.expect('employee', $$report_to = null$$, false);
select pg_temp.expect('employee', $$level = 'HR_Manager'$$, false);
select pg_temp.expect('employee', $$join_date = '2010-01-01'$$, false);
select pg_temp.expect('employee', $$role = 'admin'$$, false);
select pg_temp.expect('employee', $$national_id_number = '1'$$, false);
select pg_temp.expect('employee', $$job_title = 'Director'$$, false);
select pg_temp.expect('employee', $$phone = '013', grade = 'G1'$$, false);
reset role;

select pg_temp.sign_in('hr');
set local role authenticated;
select pg_temp.expect('HR Manager', $$join_date = '2020-01-01', grade = 'G2', report_to = null$$, true);
reset role;

rollback;
