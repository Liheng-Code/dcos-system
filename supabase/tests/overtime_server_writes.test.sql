-- A signed-in user cannot write overtime data directly.
--   docker exec -i supabase_db_dcos-system psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/overtime_server_writes.test.sql
begin;

create temp table t_who (id uuid) on commit drop;
insert into t_who values (gen_random_uuid());
grant select on t_who to authenticated;

insert into auth.users (id, instance_id, aud, role, email)
select id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'staff@ot.test' from t_who;
insert into public.profiles (id, email, full_name, status)
select id, 'staff@ot.test', 'OT staff', 'active' from t_who
on conflict (id) do update set status = 'active';
insert into public.overtime_requests (employee_id, ot_type, start_time, end_time, hours, reason, status)
select id, 'weekday', '2031-03-03 18:00', '2031-03-03 20:00', 2, 'draft', 'draft' from t_who;

create function pg_temp.refused(label text, p_sql text) returns void language plpgsql as $$
declare n int;
begin
  execute p_sql;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL %', label; end if;
  raise notice 'PASS %', label;
exception when insufficient_privilege then
  raise notice 'PASS %', label;
end $$;

select set_config('request.jwt.claims', jsonb_build_object('sub', id, 'role', 'authenticated')::text, true),
       set_config('request.jwt.claim.sub', id::text, true) from t_who;
set local role authenticated;

select pg_temp.refused('cannot create an approved request', $$
  insert into public.overtime_requests (employee_id, ot_type, start_time, end_time, hours, reason, status)
  values (auth.uid(), 'weekday', '2031-03-04 18:00', '2031-03-04 20:00', 2, 'x', 'approved')$$);
select pg_temp.refused('cannot approve their own draft', $$
  update public.overtime_requests set status = 'approved' where employee_id = auth.uid()$$);
select pg_temp.refused('cannot add an overtime record', $$
  insert into public.overtime_records (employee_id) values (auth.uid())$$);
select pg_temp.refused('cannot forge an audit entry', $$
  insert into public.overtime_audit_log (ot_request_id, action, performed_by)
  select id, 'approved', auth.uid() from public.overtime_requests where employee_id = auth.uid()$$);
select pg_temp.refused('cannot send a notification', $$
  insert into public.overtime_notifications (event_type, recipient_id, subject, body)
  values ('request_approved', auth.uid(), 'x', 'x')$$);

reset role;
rollback;
