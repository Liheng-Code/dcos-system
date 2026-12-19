-- 20261219130000: bell alerts when tender work is assigned, moved or re-dated (tender_workstreams_notify).
--   docker exec -i supabase_db_dcos-system psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/tender_assignment_alerts.test.sql
-- One transaction, rolled back. "ALL TENDER ASSIGNMENT ALERT TESTS PASSED" means success.

begin;

create temp table t_ctx (k text primary key, v uuid) on commit drop;
create or replace function pg_temp.ctx(p text) returns uuid language sql as $$ select v from t_ctx where k = p $$;
create or replace function pg_temp.ok(p_cond boolean, p_label text) returns void language plpgsql as $$
begin
  if p_cond is not true then raise exception 'TEST FAILED [%]', p_label; end if;
  raise notice 'ok   %', p_label;
end $$;
-- Alerts of one person since the last call to pg_temp.clear().
create or replace function pg_temp.got(p text) returns setof task_alerts language sql as $$
  select * from task_alerts where recipient_id = pg_temp.ctx(p) and alert_type like 'tender\_%' $$;
create or replace function pg_temp.clear() returns void language sql as $$ delete from task_alerts where alert_type like 'tender\_%' $$;

insert into t_ctx select 'tender', w.tender_id from tender_workstreams w
  where qs_tender_project(w.tender_id) is not null group by 1, w.tender_id having count(*) = 13 limit 1;
insert into t_ctx select 'admin', id from profiles where role = 'admin' order by created_at limit 1;
insert into t_ctx select 'a', id from profiles where id <> pg_temp.ctx('admin') order by created_at, id limit 1;
insert into t_ctx select 'b', id from profiles where id not in (pg_temp.ctx('admin'), pg_temp.ctx('a')) order by created_at, id limit 1;
update tender_workstreams set required = code <> 'technical_bim', owner_id = null, due_date = '2027-01-01' where tender_id = pg_temp.ctx('tender');
select pg_temp.clear();
select set_config('request.jwt.claims', jsonb_build_object('sub', pg_temp.ctx('admin')::text, 'role', 'authenticated')::text, true);

update tender_workstreams set owner_id = pg_temp.ctx('a')
  where tender_id = pg_temp.ctx('tender') and code in ('qs_tendering', 'commercial', 'technical_bim');
select pg_temp.ok((select count(*) = 1 and min(alert_type) = 'tender_assigned'
  and min(body) = 'QS Tendering, Commercial Review. Due 1 Jan 2027.' and min(metadata ->> 'href') like '/dashboard/projects/%/management'
  and bool_and(actor_id = pg_temp.ctx('admin') and project_id = qs_tender_project(pg_temp.ctx('tender')))
  from pg_temp.got('a')), 'one alert lists all items of one save, without the unneeded one');

select pg_temp.clear();
update tender_workstreams set owner_id = pg_temp.ctx('b') where tender_id = pg_temp.ctx('tender') and code = 'qs_tendering';
select pg_temp.ok((select count(*) = 1 and min(metadata ->> 'href') like '%/qs' from pg_temp.got('b') where alert_type = 'tender_assigned'),
  'the new owner is told and lands on the right page');
select pg_temp.ok((select count(*) = 1 and min(body) = 'QS Tendering: now with ' || (select full_name from profiles where id = pg_temp.ctx('b')) || '.'
  from pg_temp.got('a') where alert_type = 'tender_unassigned'), 'the previous owner is told who has it');

select pg_temp.clear();
update tender_workstreams set due_date = '2027-01-05' where tender_id = pg_temp.ctx('tender') and code = 'qs_tendering';
select pg_temp.ok((select count(*) = 1 and min(body) = 'QS Tendering: now due 5 Jan 2027.' from pg_temp.got('b') where alert_type = 'tender_due_changed'),
  'the owner is told about a new date');

select pg_temp.clear();
update tender_workstreams set owner_id = pg_temp.ctx('b') where tender_id = pg_temp.ctx('tender') and code in ('qs_tendering', 'commercial', 'risk');
select pg_temp.ok((select count(*) = 1 and min(body) = 'Commercial Review, Risk & Opportunity. Due 1 Jan 2027.' from pg_temp.got('b')),
  'work already owned is not announced again');
select pg_temp.clear();
update tender_workstreams set owner_id = pg_temp.ctx('b'), due_date = case code when 'planning' then date '2027-01-02' end
  where tender_id = pg_temp.ctx('tender') and code in ('planning', 'procurement');
select pg_temp.ok((select min(body) = 'Tender Planning (due 2 Jan 2027), Procurement.' from pg_temp.got('b')), 'different dates are shown per item');

select pg_temp.clear();
update tender_workstreams set owner_id = pg_temp.ctx('admin') where tender_id = pg_temp.ctx('tender') and code = 'documents';
update tender_workstreams set status = 'in_progress' where tender_id = pg_temp.ctx('tender');
select pg_temp.ok(not exists (select 1 from task_alerts where alert_type like 'tender\_%'), 'no alert for your own work or a status change');

-- As a signed-in user: the save works and the alert writer itself cannot be called.
set local role authenticated;
do $$ begin
  perform public.tender_workstream_alert(null, null, null, 'tender_assigned', 'x', 'x', 'qs');
  raise exception 'TEST FAILED [alert writer is callable]';
exception when insufficient_privilege then raise notice 'ok   users cannot call the alert writer'; end $$;
reset role;

do $$ begin raise notice 'ALL TENDER ASSIGNMENT ALERT TESTS PASSED'; end $$;
rollback;
