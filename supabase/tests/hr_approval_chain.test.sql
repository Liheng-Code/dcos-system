-- Leave approvers follow the organization chart, and a signed-in user cannot decide their own request.
--   docker exec -i supabase_db_dcos-system psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/hr_approval_chain.test.sql
-- Builds its own chart (boss > manager > staff, plus an HR head), and rolls everything back.
begin;

create temp table t_who (k text primary key, id uuid) on commit drop;
insert into t_who select k, gen_random_uuid() from unnest(array['boss','manager','staff','hr','loner']) k;
grant select on t_who to authenticated;

create function pg_temp.who(p text) returns uuid language sql as $$ select id from t_who where k = p $$;

insert into auth.users (id, instance_id, aud, role, email)
select id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', k || '@approval.test' from t_who;
insert into public.profiles (id, email, full_name, status)
select id, k || '@approval.test', 'Approval ' || k, 'active' from t_who
on conflict (id) do update set status = 'active';

update public.profiles set report_to = null where id in (select id from t_who);
update public.profiles set report_to = pg_temp.who('boss')::text where id in (pg_temp.who('manager'), pg_temp.who('hr'));
update public.profiles set report_to = pg_temp.who('manager')::text where id = pg_temp.who('staff');
update public.departments set department_head = pg_temp.who('hr') where department_code = 'HR';

create function pg_temp.expect(label text, p text, a1 text, a2 text, skip boolean) returns void language plpgsql as $$
declare c record;
begin
  select * into c from public.hr_approval_chain(pg_temp.who(p));
  if c.first_approver is distinct from pg_temp.who(a1) or c.final_approver is distinct from pg_temp.who(a2) or c.no_approval <> skip then
    raise exception 'FAIL %: got %', label, c;
  end if;
  raise notice 'PASS %', label;
end $$;

select pg_temp.expect('staff: line manager, then HR', 'staff', 'manager', 'hr', false);
select pg_temp.expect('manager: the boss, then HR', 'manager', 'boss', 'hr', false);
select pg_temp.expect('HR head: line manager only', 'hr', 'boss', null, false);
select pg_temp.expect('top of the chart: no approval', 'boss', null, null, true);
select pg_temp.expect('no manager and no reports: HR only', 'loner', 'hr', null, false);

update public.profiles set status = 'inactive' where id = pg_temp.who('manager');
select pg_temp.expect('inactive manager is skipped', 'staff', 'boss', 'hr', false);
update public.profiles set status = 'active' where id = pg_temp.who('manager');

-- As the signed-in staff member: ask for an approved request approved by themselves.
select set_config('request.jwt.claims', jsonb_build_object('sub', pg_temp.who('staff'), 'role', 'authenticated')::text, true);
select set_config('request.jwt.claim.sub', pg_temp.who('staff')::text, true);
set local role authenticated;
insert into public.leave_requests (employee_id, requested_by_id, leave_type_id, start_date, end_date, days_requested, reason, status, approver_1_id, approver_1_status)
select pg_temp.who('staff'), pg_temp.who('staff'), (select id from public.leave_types limit 1), '2031-03-03', '2031-03-03', 1, 'test', 'approved', pg_temp.who('staff'), 'approved';

do $$
declare r record; n int;
begin
  select * into r from public.leave_requests where employee_id = pg_temp.who('staff');
  if r.status <> 'submitted' or r.approver_1_id <> pg_temp.who('manager') or r.approver_1_status <> 'pending' or r.approver_2_id <> pg_temp.who('hr') then
    raise exception 'FAIL insert is forced onto the chart: got % % %', r.status, r.approver_1_id, r.approver_1_status;
  end if;
  raise notice 'PASS insert is forced onto the chart';
  update public.leave_requests set status = 'approved' where id = r.id;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL an employee changed their own request'; end if;
  raise notice 'PASS an employee cannot change their own request';
  if (select count(*) from public.hr_approval_chain(pg_temp.who('staff'))) <> 1 then
    raise exception 'FAIL an employee cannot read their own chain';
  end if;
  if exists (select 1 from public.hr_approval_chain(pg_temp.who('manager'))) or exists (select 1 from public.hr_approval_chains()) then
    raise exception 'FAIL an employee can read other people''s chains';
  end if;
  if exists (select 1 from public.hr_my_approvees()) then
    raise exception 'FAIL someone who approves nobody has approvees';
  end if;
  raise notice 'PASS an employee reads only their own chain';
end $$;

-- The manager sees the one person whose requests come to them first.
select set_config('request.jwt.claims', jsonb_build_object('sub', pg_temp.who('manager'), 'role', 'authenticated')::text, true);
select set_config('request.jwt.claim.sub', pg_temp.who('manager')::text, true);

do $$
begin
  if (select array_agg(employee_id) from public.hr_my_approvees()) is distinct from array[pg_temp.who('staff')]
     or (select step from public.hr_my_approvees()) <> 'first' then
    raise exception 'FAIL the manager''s approvees are wrong';
  end if;
  raise notice 'PASS the manager sees whose requests they approve';
end $$;

reset role;

-- The top of the chart is approved at once.
insert into public.leave_requests (employee_id, requested_by_id, leave_type_id, start_date, end_date, days_requested, reason, status)
select pg_temp.who('boss'), pg_temp.who('boss'), (select id from public.leave_types limit 1), '2031-03-03', '2031-03-04', 2, 'test', 'submitted';

do $$
begin
  if (select status from public.leave_requests where employee_id = pg_temp.who('boss')) <> 'approved' then
    raise exception 'FAIL top of the chart is not auto-approved';
  end if;
  if (select count(*) from public.attendance_records where employee_id = pg_temp.who('boss') and attendance_type = 'LEAVE') <> 2 then
    raise exception 'FAIL attendance not posted';
  end if;
  raise notice 'PASS top of the chart is approved and posted';
end $$;

rollback;
