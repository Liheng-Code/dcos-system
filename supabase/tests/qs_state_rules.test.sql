-- QS RBAC step 7 (20261209160000): record-state rules R5 to R8.
--   docker exec -i supabase_db_dcos-system psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/qs_state_rules.test.sql
-- One transaction, rolled back. "ALL QS STATE RULE TESTS PASSED" means success.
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
  ('bi', (select id from public.qs_boq_items where baseline_status = 'locked' order by id limit 1)),
  ('pd', (select id from public.qs_progress_claims where status = 'paid' limit 1));
insert into t_ctx values ('pA', (select project_id from public.qs_boq_items where id = pg_temp.ctx('bi')));

-- Fixtures (as postgres): a claim in internal review prepared by u1, a submitted VO raised by u1, a pending drawdown by u1.
insert into public.qs_progress_claims (project_id, claim_number, period_start, period_end, retention_pct,
                                       retention_amount, advance_recovery_this_period, created_by, status)
values (pg_temp.ctx('pA'), 9901, current_date - 30, current_date, 5, 100, 50, pg_temp.ctx('u1'), 'internal_review');
insert into t_ctx values ('cl', (select id from public.qs_progress_claims where project_id = pg_temp.ctx('pA') and claim_number = 9901));
insert into public.qs_claim_items (claim_id, description, scheduled_value, this_period) values (pg_temp.ctx('cl'), 'T line', 1000, 100);
insert into public.qs_variation_orders (project_id, vo_number, title, status, created_by, submitted_by)
values (pg_temp.ctx('pA'), 'T-VO-9901', 'test', 'submitted', pg_temp.ctx('u1'), pg_temp.ctx('u1'));
insert into t_ctx values ('vo', (select id from public.qs_variation_orders where vo_number = 'T-VO-9901'));
insert into public.qs_contingency_drawdowns (project_id, amount, reason, created_by) values (pg_temp.ctx('pA'), 10, 'T draw', pg_temp.ctx('u1'));
insert into t_ctx values ('cd', (select id from public.qs_contingency_drawdowns where reason = 'T draw'));

select pg_temp.only_role(pg_temp.ctx('u1'), 'QS');
select pg_temp.only_role(pg_temp.ctx('u2'), 'QS');

-- R5: locked BOQ line
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u1'), format('update qs_boq_items set quantity = quantity + 1 where id = %L', pg_temp.ctx('bi'))) = -1, 'R5 QS: cannot change the quantity of a locked BOQ line');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u1'), format('update qs_boq_items set notes = ''t'' where id = %L', pg_temp.ctx('bi'))) = 1, 'R5 QS: can still edit notes on a locked line');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u1'), format('update qs_boq_items set baseline_status = ''revised'' where id = %L', pg_temp.ctx('bi'))) = -1, 'R5 QS (no BOQ approve): cannot reopen a locked line');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u1'), format('delete from qs_boq_items where id = %L', pg_temp.ctx('bi'))) = 0, 'R8: a locked BOQ line cannot be deleted');
select pg_temp.only_role(pg_temp.ctx('u2'), 'L1');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('update qs_boq_items set baseline_status = ''revised'' where id = %L', pg_temp.ctx('bi'))) = 1, 'R5 Director: reopens the line');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u1'), format('update qs_boq_items set quantity = quantity + 1 where id = %L', pg_temp.ctx('bi'))) = 1, 'R5 QS: edits the reopened line');
select pg_temp.only_role(pg_temp.ctx('u2'), 'QS');

-- R6: claim preparer cannot approve; another QS can
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u1'), format('insert into qs_claim_approvals (claim_id, step, approver_role, decision) values (%L, 1, ''QS'', ''approved'')', pg_temp.ctx('cl'))) = -1, 'R6: the preparer cannot approve their claim');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('insert into qs_claim_approvals (claim_id, step, approver_role, decision) values (%L, 1, ''QS'', ''approved'')', pg_temp.ctx('cl'))) = 1, 'R6: another QS approves step 1');
select pg_temp.ok((select user_id from public.qs_claim_approvals where claim_id = pg_temp.ctx('cl')) = pg_temp.ctx('u2'), 'R6: the approval is recorded under the approver');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('insert into qs_claim_approvals (claim_id, step, approver_role, decision, user_id) values (%L, 2, ''PM'', ''approved'', %L)', pg_temp.ctx('cl'), pg_temp.ctx('u1'))) = -1, 'R6: cannot record a decision for someone else');

-- R5: submitted claim lines (step 2 of the chain recorded as postgres; chain rules are tested in qs_approval_chains)
insert into public.qs_claim_approvals (claim_id, step, approver_role, decision, user_id) values (pg_temp.ctx('cl'), 2, 'PM', 'approved', pg_temp.ctx('u2'));
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('update qs_progress_claims set status = ''submitted'' where id = %L', pg_temp.ctx('cl'))) = 1, 'claim submitted to the client');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('update qs_claim_items set this_period = 200 where claim_id = %L', pg_temp.ctx('cl'))) = -1, 'R5: claimed values frozen after submission');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('update qs_claim_items set client_adjustment = -10, adjustment_reason = ''t'' where claim_id = %L', pg_temp.ctx('cl'))) = 1, 'R5: client adjustment still recorded');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('insert into qs_claim_items (claim_id, description) values (%L, ''x'')', pg_temp.ctx('cl'))) = -1, 'R5: no new lines after submission');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('delete from qs_claim_items where claim_id = %L', pg_temp.ctx('cl'))) = 0, 'R8: no line deletes after submission');

-- R7: certify posts the ledgers; the app cannot write them
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('update qs_progress_claims set status = ''certified'', certified_amount = 900 where id = %L', pg_temp.ctx('cl'))) = 1, 'claim certified');
select pg_temp.ok((select count(*) from public.qs_retention_ledger where claim_id = pg_temp.ctx('cl') and transaction_type = 'deduction' and amount = 100) = 1, 'R7: certify posts the retention deduction');
select pg_temp.ok((select count(*) from public.qs_advance_recovery_ledger where claim_id = pg_temp.ctx('cl') and amount = 50) = 1, 'R7: certify posts the advance recovery');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('insert into qs_retention_ledger (project_id, transaction_type, amount) values (%L, ''release'', 1)', pg_temp.ctx('pA'))) = -1, 'R7: no direct retention ledger insert');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), 'update qs_advance_recovery_ledger set amount = 0') = 0, 'R7: no direct advance ledger update');

-- R5: certified claim frozen except payment
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('update qs_progress_claims set notes = ''x'' where id = %L', pg_temp.ctx('cl'))) = -1, 'R5: a certified claim cannot be edited');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('update qs_progress_claims set status = ''draft'' where id = %L', pg_temp.ctx('cl'))) = -1, 'R5: a certified claim cannot go back to draft');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('update qs_claim_items set client_adjustment = 0 where claim_id = %L', pg_temp.ctx('cl'))) = -1, 'R5: certified claim lines frozen');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('update qs_progress_claims set status = ''paid'', paid_at = now() where id = %L', pg_temp.ctx('cl'))) = 1, 'R5: certified -> paid allowed');
select pg_temp.only_role(pg_temp.ctx('u2'), 'L1');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('delete from qs_progress_claims where id = %L', pg_temp.ctx('cl'))) = 0, 'R8: Director cannot delete a paid claim');
select pg_temp.only_role(pg_temp.ctx('u2'), 'QS');

-- R7 + R6: retention release through the RPCs
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u1'), format('select count(*) from (select qs_request_retention_release(%L, 60, ''practical_completion'')) x', pg_temp.ctx('pA'))) = 1, 'R7: QS requests a release through the RPC');
insert into t_ctx values ('rr', (select id from public.qs_retention_ledger where project_id = pg_temp.ctx('pA') and transaction_type = 'release' and approval_status = 'pending' and created_by = pg_temp.ctx('u1')));
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u1'), format('select count(*) from (select qs_request_retention_release(%L, 1000000000, ''other'')) x', pg_temp.ctx('pA'))) = -1, 'R7: cannot request more than is held');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u1'), format('select count(*) from (select qs_decide_retention_release(%L)) x', pg_temp.ctx('rr'))) = -1, 'R6: the requester cannot approve the release');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('select count(*) from (select qs_decide_retention_release(%L)) x', pg_temp.ctx('rr'))) = 1, 'R7: another approver approves the release');
select pg_temp.ok((select approval_status = 'approved' and approved_by = pg_temp.ctx('u2') from public.qs_retention_ledger where id = pg_temp.ctx('rr')), 'release recorded as approved by the approver');

-- R6 + R5: VO
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u1'), format('insert into qs_vo_approvals (vo_id, step, approver_role, decision) values (%L, 1, ''PM'', ''approved'')', pg_temp.ctx('vo'))) = -1, 'R6: the submitter cannot approve their VO step');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u1'), format('update qs_variation_orders set status = ''approved'' where id = %L', pg_temp.ctx('vo'))) = -1, 'R6: the submitter cannot approve their VO');
insert into public.qs_vo_approvals (vo_id, step, approver_role, decision, user_id) values (pg_temp.ctx('vo'), 1, 'PM', 'approved', pg_temp.ctx('u2'));
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('update qs_variation_orders set status = ''approved'' where id = %L', pg_temp.ctx('vo'))) = 1, 'R6: another QS approves the VO');
select pg_temp.ok((select approved_by from public.qs_variation_orders where id = pg_temp.ctx('vo')) = pg_temp.ctx('u2'), 'R6: approved_by is the approver');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('update qs_variation_orders set title = ''x'' where id = %L', pg_temp.ctx('vo'))) = -1, 'R5: an approved VO cannot be edited');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('insert into qs_vo_items (vo_id, description, unit, quantity, unit_rate) values (%L, ''x'', ''m'', 1, 1)', pg_temp.ctx('vo'))) = -1, 'R5: no lines added to an approved VO');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('delete from qs_variation_orders where id = %L', pg_temp.ctx('vo'))) = 0, 'R8: an approved VO cannot be deleted');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('update qs_variation_orders set status = ''implemented'' where id = %L', pg_temp.ctx('vo'))) = 1, 'R5: approved -> implemented allowed');

-- R6 + R5: contingency drawdown
select pg_temp.only_role(pg_temp.ctx('u1'), 'L3');
select pg_temp.only_role(pg_temp.ctx('u2'), 'L3');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u1'), format('update qs_contingency_drawdowns set status = ''approved'' where id = %L', pg_temp.ctx('cd'))) = -1, 'R6: the requester cannot approve their drawdown');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('update qs_contingency_drawdowns set status = ''approved'' where id = %L', pg_temp.ctx('cd'))) = 1, 'R6: another PM approves the drawdown');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('update qs_contingency_drawdowns set amount = 999 where id = %L', pg_temp.ctx('cd'))) = -1, 'R5: an approved drawdown cannot be changed');

-- R5: an existing paid claim stays frozen
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('update qs_progress_claims set notes = ''x'' where id = %L', pg_temp.ctx('pd'))) in (-1, 0), 'R5: an existing paid claim cannot be edited');

do $$ begin raise notice 'ALL QS STATE RULE TESTS PASSED'; end $$;
rollback;
