-- QS RBAC step 8 (20261209170000): R10 approval chains from configuration.
--   docker exec -i supabase_db_dcos-system psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/qs_approval_chains.test.sql
-- One transaction, rolled back. "ALL QS APPROVAL CHAIN TESTS PASSED" means success.
-- Borrows two users with no roles; changes nothing that stays.

begin;

create temp table t_ctx (k text primary key, v uuid) on commit drop;
grant all on t_ctx to public;

create or replace function pg_temp.ctx(p text) returns uuid language sql as $$ select v from t_ctx where k = p $$;
create or replace function pg_temp.ok(p_cond boolean, p_label text) returns void language plpgsql as $$
begin
  if p_cond is not true then raise exception 'TEST FAILED [%]', p_label; end if;
  raise notice 'ok   %', p_label;
end $$;
create or replace function pg_temp.sign_in(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', case when p_user is null then '' else jsonb_build_object('sub', p_user::text, 'role', 'authenticated')::text end, true);
  perform set_config('request.jwt.claim.sub', coalesce(p_user::text, ''), true);
end $$;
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
create or replace function pg_temp.as_user_json(p_user uuid, p_sql text) returns jsonb language plpgsql as $$
declare j jsonb;
begin
  perform pg_temp.sign_in(p_user);
  set local role authenticated;
  execute p_sql into j;
  reset role;
  perform pg_temp.sign_in(null);
  return j;
end $$;
create or replace function pg_temp.only_role(p_user uuid, p_role text, p_project uuid default null) returns void language plpgsql as $$
begin
  update public.role_assignments set revoked_at = now() where user_id = p_user and revoked_at is null;
  insert into public.role_assignments (company_id, user_id, role_code, scope_type, project_id, valid_from)
  values ((select company_id from public.role_assignments limit 1), p_user, p_role,
          case when p_project is null then 'company' else 'project' end, p_project, public.dcos_today() - 1);
end $$;

insert into t_ctx values
  ('u1', '8838df3f-7bec-475a-9c5e-d533fdd5fe91'),
  ('u2', 'ec389f01-dd9c-4f84-9cb1-ee268ea9cfc0'),
  ('pA', (select project_id from public.qs_boq_items where baseline_status = 'locked' order by id limit 1)),
  ('tA', (select tender_id from public.tender_boq_items group by 1 order by count(*) desc limit 1));
insert into t_ctx values ('pT', public.qs_tender_project(pg_temp.ctx('tA')));
insert into t_ctx values ('pX', (select id from public.projects where id not in (pg_temp.ctx('pA'), pg_temp.ctx('pT')) limit 1));
delete from public.project_approval_flows
where project_id in (pg_temp.ctx('pA'), pg_temp.ctx('pT')) and flow_type in ('qs_claim_approval', 'qs_vo_approval', 'tender_bid_approval');

-- Fixtures (as postgres): VOs of 10,000 and 60,000 and a draft VO, all raised by u1; a claim in internal review by u1.
insert into public.qs_variation_orders (project_id, vo_number, title, status, total_amount, created_by, submitted_by) values
  (pg_temp.ctx('pA'), 'T-VO-9911', 'mid', 'submitted', 10000, pg_temp.ctx('u1'), pg_temp.ctx('u1')),
  (pg_temp.ctx('pA'), 'T-VO-9912', 'big', 'submitted', 60000, pg_temp.ctx('u1'), pg_temp.ctx('u1')),
  (pg_temp.ctx('pA'), 'T-VO-9913', 'draft', 'draft', 100, pg_temp.ctx('u1'), null);
insert into t_ctx values
  ('vm', (select id from public.qs_variation_orders where vo_number = 'T-VO-9911')),
  ('vb', (select id from public.qs_variation_orders where vo_number = 'T-VO-9912')),
  ('vd', (select id from public.qs_variation_orders where vo_number = 'T-VO-9913'));
insert into public.qs_progress_claims (project_id, claim_number, period_start, period_end, retention_pct, created_by, status)
values (pg_temp.ctx('pA'), 9911, current_date - 30, current_date, 5, pg_temp.ctx('u1'), 'internal_review');
insert into t_ctx values ('cl', (select id from public.qs_progress_claims where project_id = pg_temp.ctx('pA') and claim_number = 9911));

-- 1. Defaults: VO thresholds by amount, can_decide by role
select pg_temp.only_role(pg_temp.ctx('u2'), 'QS');
select pg_temp.ok(jsonb_array_length(pg_temp.as_user_json(pg_temp.ctx('u2'), format('select qs_approval_steps(%L, ''qs_vo_approval'', 1000)', pg_temp.ctx('pA')))) = 1, 'default VO chain: under 5,000 has one step');
select pg_temp.ok(jsonb_array_length(pg_temp.as_user_json(pg_temp.ctx('u2'), format('select qs_approval_steps(%L, ''qs_vo_approval'', 10000)', pg_temp.ctx('pA')))) = 2, 'default VO chain: 10,000 has two steps');
select pg_temp.ok(jsonb_array_length(pg_temp.as_user_json(pg_temp.ctx('u2'), format('select qs_approval_steps(%L, ''qs_vo_approval'', 60000)', pg_temp.ctx('pA')))) = 3, 'default VO chain: 60,000 has three steps');
select pg_temp.ok((pg_temp.as_user_json(pg_temp.ctx('u2'), format('select qs_approval_steps(%L, ''qs_vo_approval'', 10000)', pg_temp.ctx('pA'))) -> 1 ->> 'can_decide')::boolean
  and not (pg_temp.as_user_json(pg_temp.ctx('u2'), format('select qs_approval_steps(%L, ''qs_vo_approval'', 10000)', pg_temp.ctx('pA'))) -> 0 ->> 'can_decide')::boolean,
  'QS can decide the QS step, not the PM step');

-- 2. VO decisions follow the chain
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('insert into qs_vo_approvals (vo_id, step, approver_role, decision) values (%L, 1, ''x'', ''approved'')', pg_temp.ctx('vm'))) = -1, 'QS cannot decide the PM step');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('insert into qs_vo_approvals (vo_id, step, approver_role, decision) values (%L, 2, ''x'', ''approved'')', pg_temp.ctx('vm'))) = -1, 'QS cannot approve step 2 before step 1');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('update qs_variation_orders set status = ''approved'' where id = %L', pg_temp.ctx('vm'))) = -1, 'VO cannot be approved before its chain');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('update qs_variation_orders set status = ''implemented'' where id = %L', pg_temp.ctx('vm'))) = -1, 'a submitted VO cannot jump to implemented');
select pg_temp.only_role(pg_temp.ctx('u2'), 'L3');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('insert into qs_vo_approvals (vo_id, step, approver_role, decision) values (%L, 1, ''x'', ''approved'')', pg_temp.ctx('vd'))) = -1, 'a draft VO takes no decisions');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('insert into qs_vo_approvals (vo_id, step, approver_role, decision) values (%L, 1, ''x'', ''approved'')', pg_temp.ctx('vm'))) = 1, 'PM decides step 1');
select pg_temp.ok((select approver_role from public.qs_vo_approvals where vo_id = pg_temp.ctx('vm') and step = 1) = 'PM', 'approver_role comes from the chain');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('insert into qs_vo_approvals (vo_id, step, approver_role, decision) values (%L, 3, ''x'', ''approved'')', pg_temp.ctx('vm'))) = -1, 'step 3 is not in a 10,000 VO chain');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('insert into qs_vo_approvals (vo_id, step, approver_role, decision) values (%L, 2, ''x'', ''approved'')', pg_temp.ctx('vm'))) = -1, 'PM cannot decide the QS step');
select pg_temp.only_role(pg_temp.ctx('u2'), 'QS', pg_temp.ctx('pX'));
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('insert into qs_vo_approvals (vo_id, step, approver_role, decision) values (%L, 2, ''x'', ''approved'')', pg_temp.ctx('vm'))) = -1, 'QS on another project cannot decide');
select pg_temp.only_role(pg_temp.ctx('u2'), 'QS', pg_temp.ctx('pA'));
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('insert into qs_vo_approvals (vo_id, step, approver_role, decision) values (%L, 2, ''x'', ''approved'')', pg_temp.ctx('vm'))) = 1, 'QS on this project decides step 2');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('update qs_variation_orders set status = ''approved'' where id = %L', pg_temp.ctx('vm'))) = 1, 'VO approved once its chain is complete');

-- 3. Claim decisions follow the chain
select pg_temp.only_role(pg_temp.ctx('u2'), 'L3');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('insert into qs_claim_approvals (claim_id, step, approver_role, decision) values (%L, 2, ''x'', ''approved'')', pg_temp.ctx('cl'))) = -1, 'PM cannot endorse before the QS review');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('update qs_progress_claims set status = ''submitted'' where id = %L', pg_temp.ctx('cl'))) = -1, 'claim cannot skip its chain to submitted');
select pg_temp.only_role(pg_temp.ctx('u2'), 'QS');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('insert into qs_claim_approvals (claim_id, step, approver_role, decision) values (%L, 1, ''x'', ''approved'')', pg_temp.ctx('cl'))) = 1, 'QS reviews step 1');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('update qs_progress_claims set status = ''pm_endorsed'' where id = %L', pg_temp.ctx('cl'))) = -1, 'claim not endorsed with step 2 open');
select pg_temp.only_role(pg_temp.ctx('u2'), 'L3');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('insert into qs_claim_approvals (claim_id, step, approver_role, decision) values (%L, 2, ''x'', ''approved'')', pg_temp.ctx('cl'))) = 1, 'PM endorses step 2');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('update qs_progress_claims set status = ''pm_endorsed'' where id = %L', pg_temp.ctx('cl'))) = 1, 'claim endorsed once its chain is complete');

-- 4. Project chains: who may change them, validation, and use
select pg_temp.only_role(pg_temp.ctx('u1'), 'L1');
select pg_temp.only_role(pg_temp.ctx('u2'), 'QS');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('insert into project_approval_flows (project_id, flow_type, role_chain) values (%L, ''qs_vo_approval'', ''[{"label":"QS only","roles":["QS"]}]'')', pg_temp.ctx('pA'))) = -1, 'QS cannot change a QS chain');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u1'), format('insert into project_approval_flows (project_id, flow_type, role_chain) values (%L, ''qs_vo_approval'', ''[{"label":"X","roles":["NOPE"]}]'')', pg_temp.ctx('pA'))) = -1, 'a chain naming an unknown role is refused');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u1'), format('insert into project_approval_flows (project_id, flow_type, role_chain) values (%L, ''qs_vo_approval'', ''[{"label":"A","roles":["QS"],"min_amount":100},{"label":"B","roles":["L1"],"min_amount":50}]'')', pg_temp.ctx('pA'))) = -1, 'falling VO thresholds are refused');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u1'), format('insert into project_approval_flows (project_id, flow_type, role_chain) values (%L, ''tender_bid_approval'', ''[{"step":"technical","label":"T","roles":["L1"]}]'')', pg_temp.ctx('pT'))) = -1, 'a bid chain missing steps is refused');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u1'), format('insert into project_approval_flows (project_id, flow_type, role_chain) values (%L, ''qs_vo_approval'', ''[{"code":"QS","label":"QS only","roles":["QS"],"min_amount":999}]'')', pg_temp.ctx('pA'))) = 1, 'Director sets a one-step VO chain');
select pg_temp.ok((select role_chain -> 0 ->> 'step' = '1' and (role_chain -> 0 ->> 'min_amount')::numeric = 0 from public.project_approval_flows where project_id = pg_temp.ctx('pA') and flow_type = 'qs_vo_approval'), 'steps numbered, first step always applies');
select pg_temp.ok(jsonb_array_length(pg_temp.as_user_json(pg_temp.ctx('u2'), format('select qs_approval_steps(%L, ''qs_vo_approval'', 60000)', pg_temp.ctx('pA')))) = 1, 'the project chain replaces the default');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('insert into qs_vo_approvals (vo_id, step, approver_role, decision) values (%L, 1, ''x'', ''approved'')', pg_temp.ctx('vb'))) = 1, 'QS decides the single configured step');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('update qs_variation_orders set status = ''approved'' where id = %L', pg_temp.ctx('vb'))) = 1, 'a 60,000 VO approved under the project chain');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('insert into project_approval_flows (project_id, flow_type, role_chain) values (%L, ''drawing_approval'', ''["ENG","L3"]'')', pg_temp.ctx('pA'))) = 1, 'other modules'' flow types unchanged');

-- 5. Tender bid approval steps
select pg_temp.only_role(pg_temp.ctx('u2'), 'L3');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('insert into tender_bid_approvals (tender_id, round, step, decision) values (%L, 9901, ''commercial'', ''approved'')', pg_temp.ctx('tA'))) = -1, 'PM cannot decide the commercial review');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('insert into tender_bid_approvals (tender_id, round, step, decision) values (%L, 9901, ''technical'', ''approved'')', pg_temp.ctx('tA'))) = 1, 'PM decides the technical review');
select pg_temp.ok((select user_id from public.tender_bid_approvals where tender_id = pg_temp.ctx('tA') and round = 9901 and step = 'technical') = pg_temp.ctx('u2'), 'bid decision recorded under the approver');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('insert into tender_bid_approvals (tender_id, round, step, decision) values (%L, 9901, ''management'', ''approved'')', pg_temp.ctx('tA'))) = -1, 'PM cannot give management approval');
select pg_temp.only_role(pg_temp.ctx('u2'), 'QS');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('insert into tender_bid_approvals (tender_id, round, step, decision, user_id) values (%L, 9901, ''price'', ''approved'', %L)', pg_temp.ctx('tA'), pg_temp.ctx('u1'))) = -1, 'bid decision cannot be recorded for someone else');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('insert into tender_bid_approvals (tender_id, round, step, decision) values (%L, 9901, ''price'', ''approved'')', pg_temp.ctx('tA'))) = 1, 'QS decides the price review');

do $$ begin raise notice 'ALL QS APPROVAL CHAIN TESTS PASSED'; end $$;
rollback;
