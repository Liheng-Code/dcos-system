-- 20261219100000: step a tender back to an earlier stage (tender_move_back).
--   docker exec -i supabase_db_dcos-system psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/tender_move_back.test.sql
-- One transaction, rolled back. "ALL TENDER MOVE BACK TESTS PASSED" means success.

begin;

create temp table t_ctx (k text primary key, v uuid) on commit drop;
grant all on t_ctx to public;
create or replace function pg_temp.ctx(p text) returns uuid language sql as $$ select v from t_ctx where k = p $$;
create or replace function pg_temp.ok(p_cond boolean, p_label text) returns void language plpgsql as $$
begin
  if p_cond is not true then raise exception 'TEST FAILED [%]', p_label; end if;
  raise notice 'ok   %', p_label;
end $$;
create or replace function pg_temp.move(p_from text, p_to text, p_reason text) returns text language plpgsql as $$
begin
  perform public.tender_move_back(pg_temp.ctx('project'), p_from, p_to, p_reason);
  return 'ok';
exception when others then
  return split_part(sqlerrm, ':', 1);
end $$;
create or replace function pg_temp.act_as(p text) returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object('sub', pg_temp.ctx(p)::text, 'role', 'authenticated')::text, true);
$$;

-- Fixture: a linked tender at Tendering with a Go decision, an approver and a user without tender rights.
insert into t_ctx select 'project', d.project_id from project_precontract_details d
  where d.tender_register_id is not null order by d.created_at limit 1;
insert into t_ctx select 'admin', id from profiles where role = 'admin' order by created_at limit 1;
insert into t_ctx select 'nobody', p.id from profiles p
  where p.id <> pg_temp.ctx('admin') order by p.created_at limit 1;
delete from user_roles where user_id = pg_temp.ctx('nobody');
insert into user_roles (user_id, role_code) values (pg_temp.ctx('nobody'), 'VIEW');
update profiles set role = 'viewer' where id = pg_temp.ctx('nobody');

update project_precontract_details
   set tender_stage = 'tendering', go_no_go_decision = 'go', go_no_go_date = current_date,
       go_no_go_by = pg_temp.ctx('admin'), go_no_go_rationale = 'ZZ rationale', go_no_go_criteria = '{"risk":{"score":4}}'
 where project_id = pg_temp.ctx('project');

set local role authenticated;

select pg_temp.act_as('nobody');
select pg_temp.ok(pg_temp.move('tendering', 'go_no_go', 'x') = 'MOVE_DENIED', 'a user without the right is refused');

select pg_temp.act_as('admin');
select pg_temp.ok(pg_temp.move('tendering', 'go_no_go', '  ') = 'MOVE_REASON', 'a reason is required');
select pg_temp.ok(pg_temp.move('review', 'tendering', 'x') = 'MOVE_STAGE', 'it never moves a tender forward');
select pg_temp.ok(pg_temp.move('approval', 'tendering', 'x') = 'MOVE_STAGE', 'it does not bypass the bid approval');
select pg_temp.ok(pg_temp.move('submitted', 'tendering', 'x') = 'MOVE_STAGE', 'a submitted tender stays frozen');
select pg_temp.ok(pg_temp.move('review', 'opportunity', 'x') = 'MOVE_CHANGED', 'a stale screen is refused');

select pg_temp.ok(pg_temp.move('tendering', 'go_no_go', 'Go recorded by mistake') = 'ok', 'Tendering moves back to Go / No-Go');
select pg_temp.ok((select tender_stage = 'go_no_go' and go_no_go_decision is null and go_no_go_by is null and go_no_go_date is null
  from project_precontract_details where project_id = pg_temp.ctx('project')), 'the Go decision is withdrawn');
select pg_temp.ok((select go_no_go_rationale = 'ZZ rationale' and go_no_go_criteria -> 'risk' ->> 'score' = '4'
  from project_precontract_details where project_id = pg_temp.ctx('project')), 'scores and rationale are kept');
select pg_temp.ok(pg_temp.move('go_no_go', 'opportunity', 'Wrong client') = 'ok', 'it can go back more than one step');

reset role;
select pg_temp.ok((select r.status = 'draft' from tender_register r join project_precontract_details d on d.tender_register_id = r.id
  where d.project_id = pg_temp.ctx('project')), 'the tender register follows');
select pg_temp.ok((select count(*) = 1 from audit_events where table_name = 'project_precontract_details'
  and project_id = pg_temp.ctx('project') and reason = 'Go recorded by mistake' and actor_id = pg_temp.ctx('admin')
  and old_values ->> 'go_no_go_decision' = 'go' and new_values ->> 'tender_stage' = 'go_no_go'),
  'the audit log keeps who, why and the withdrawn decision');

do $$ begin raise notice 'ALL TENDER MOVE BACK TESTS PASSED'; end $$;
rollback;
