-- 20261219180000: outcome of a closed tender, and reopening it (tender_reopen).
--   docker exec -i supabase_db_dcos-system psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/tender_closed_outcome.test.sql
-- One transaction, rolled back. "ALL TENDER CLOSED OUTCOME TESTS PASSED" means success.

begin;

create temp table t_ctx (k text primary key, v uuid) on commit drop;
grant all on t_ctx to public;
create or replace function pg_temp.ctx(p text) returns uuid language sql as $$ select v from t_ctx where k = p $$;
create or replace function pg_temp.ok(p_cond boolean, p_label text) returns void language plpgsql as $$
begin
  if p_cond is not true then raise exception 'TEST FAILED [%]', p_label; end if;
  raise notice 'ok   %', p_label;
end $$;
create or replace function pg_temp.act_as(p text) returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object('sub', pg_temp.ctx(p)::text, 'role', 'authenticated')::text, true);
$$;

-- Fixture: a linked tender at Go / No-Go, an approver and a user without tender rights.
insert into t_ctx select 'project', d.project_id from project_precontract_details d
  where d.tender_register_id is not null order by d.created_at limit 1;
insert into t_ctx select 'admin', id from profiles where role = 'admin' order by created_at limit 1;
insert into t_ctx select 'nobody', p.id from profiles p
  where p.id <> pg_temp.ctx('admin') order by p.created_at limit 1;
delete from user_roles where user_id = pg_temp.ctx('nobody');
insert into user_roles (user_id, role_code) values (pg_temp.ctx('nobody'), 'VIEW');
update profiles set role = 'viewer' where id = pg_temp.ctx('nobody');


create or replace function pg_temp.try(p_sql text) returns text language plpgsql as $$
begin execute p_sql; return 'ok'; exception when others then return sqlerrm; end $$;
create or replace function pg_temp.upd(p_set text) returns text language sql as $$
  select pg_temp.try(format('update project_precontract_details set %s where project_id = %L', p_set, pg_temp.ctx('project'))) $$;
create or replace function pg_temp.reopen(p_reason text) returns text language sql as $$
  select split_part(pg_temp.try(format('select public.tender_reopen(%L, %L)', pg_temp.ctx('project'), p_reason)), ':', 1) $$;

update project_precontract_details
   set tender_stage = 'go_no_go', go_no_go_decision = null, go_no_go_date = null, go_no_go_by = null, closed_outcome = null,
       closed_reason = null, go_no_go_criteria = '{"risk":{"score":4}}'
 where project_id = pg_temp.ctx('project');

set local role authenticated;
select pg_temp.act_as('admin');

select pg_temp.ok(pg_temp.upd($q$closed_outcome = 'withdrawn'$q$) like 'The outcome is recorded only%', 'no outcome on an open tender');
select pg_temp.ok(pg_temp.upd($q$tender_stage = 'closed', closed_reason = 'x', closed_outcome = 'no_go'$q$) like 'A No-Go is recorded%', 'No-Go needs the decision');
select pg_temp.ok(pg_temp.upd($q$tender_stage = 'closed', closed_reason = 'x', closed_outcome = 'bogus'$q$) <> 'ok', 'an unknown outcome is refused');
select pg_temp.ok(pg_temp.upd(format($q$tender_stage = 'closed', closed_reason = 'Too risky', go_no_go_decision = 'no_go', go_no_go_date = current_date, go_no_go_by = %L$q$, pg_temp.ctx('admin'))) = 'ok', 'a No-Go closes the tender');
select pg_temp.ok((select closed_outcome = 'no_go' and award_status = 'cancelled' from project_precontract_details where project_id = pg_temp.ctx('project')), 'its outcome is filled in');

select pg_temp.ok(pg_temp.upd($q$tender_stage = 'go_no_go'$q$) like 'A reason is required to reopen%', 'no reopening without a reason');
select pg_temp.ok(pg_temp.upd($q$tender_stage = 'tendering'$q$) like 'A tender cannot move%', 'a closed tender goes nowhere else');
select pg_temp.ok(pg_temp.reopen(' ') = 'REOPEN_REASON', 'tender_reopen needs a reason');
select pg_temp.act_as('nobody');
select pg_temp.ok(pg_temp.reopen('x') = 'REOPEN_DENIED', 'a user who may not decide Go / No-Go is refused');
select pg_temp.act_as('admin');
select pg_temp.ok(pg_temp.reopen('Client sent the statement') = 'ok', 'it is reopened');
select pg_temp.ok((select tender_stage = 'go_no_go' and num_nonnulls(go_no_go_decision, go_no_go_by, go_no_go_date, closed_outcome, closed_reason) = 0
  and award_status = 'pending' and go_no_go_criteria -> 'risk' ->> 'score' = '4'
  from project_precontract_details where project_id = pg_temp.ctx('project')), 'decision and outcome are cleared, scores kept');
select pg_temp.ok(pg_temp.reopen('again') = 'REOPEN_CHANGED', 'an open tender cannot be reopened');
select pg_temp.ok(pg_temp.upd($q$tender_stage = 'closed', closed_reason = 'Client stopped', closed_outcome = 'client_cancelled'$q$) = 'ok', 'closing with another outcome works');
select pg_temp.ok(pg_temp.upd($q$closed_outcome = 'withdrawn'$q$) like 'The outcome is recorded only%', 'the outcome is fixed afterwards');

reset role;
select pg_temp.ok((select count(*) = 1 from audit_events where table_name = 'project_precontract_details'
  and project_id = pg_temp.ctx('project') and reason = 'Client sent the statement' and old_values ->> 'closed_outcome' = 'no_go'),
  'the audit log keeps the reason and the old outcome');

do $$ begin raise notice 'ALL TENDER CLOSED OUTCOME TESTS PASSED'; end $$;
rollback;
