-- QS RBAC step 3 (20261209120000): Subcon Mgmt and Contract Admin row-level security tests.
--   docker exec -i supabase_db_dcos-system psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/qs_subcontract_contract_rls.test.sql
-- One transaction, rolled back. "ALL QS SUBCONTRACT AND CONTRACT RLS TESTS PASSED" means success.
-- Borrows two users with no roles and two projects; creates its own subcontracts and contracts.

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
  ('pA', (select id from public.projects order by created_at limit 1)),
  ('pB', (select id from public.projects order by created_at offset 1 limit 1));

-- Test data, written as the database owner
with s as (insert into public.subcontracts (project_id, subcontract_no) values (pg_temp.ctx('pA'), 'RLS-SC-A') returning id)
insert into t_ctx select 'sA', id from s;
with s as (insert into public.subcontracts (project_id, subcontract_no) values (pg_temp.ctx('pB'), 'RLS-SC-B') returning id)
insert into t_ctx select 'sB', id from s;
with c as (insert into public.contract_register (project_id, contract_no, contract_type, title, party_name)
           values (pg_temp.ctx('pA'), 'RLS-C-A', 'head_contract', 'RLS test', 'Client') returning id)
insert into t_ctx select 'cA', id from c;
with c as (insert into public.contract_register (project_id, contract_no, contract_type, title, party_name)
           values (pg_temp.ctx('pB'), 'RLS-C-B', 'head_contract', 'RLS test', 'Client') returning id)
insert into t_ctx select 'cB', id from c;

-- 1. QS on project A only
select pg_temp.only_role(pg_temp.ctx('u1'), 'QS', pg_temp.ctx('pA'));
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u1'), $q$select count(*) from subcontracts where subcontract_no like 'RLS-SC-%'$q$) = 1, 'QS project A: sees only subcontract A');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u1'), format('insert into subcontract_ipcs (subcontract_id, ipc_no, period_start, period_end) values (%L, %L, current_date - 30, current_date)', pg_temp.ctx('sA'), 'RLS-IPC-1')) = 1, 'QS project A: creates a sub-IPC on A');
select pg_temp.ok((select project_id = pg_temp.ctx('pA') from public.subcontract_ipcs where ipc_no = 'RLS-IPC-1'), 'sub-IPC project_id filled from the subcontract');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u1'), format('insert into subcontract_ipcs (subcontract_id, ipc_no, period_start, period_end) values (%L, %L, current_date - 30, current_date)', pg_temp.ctx('sB'), 'RLS-IPC-2')) = -1, 'QS project A: cannot create a sub-IPC on B');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u1'), $q$select count(*) from contract_register where contract_no like 'RLS-C-%'$q$) = 1, 'QS project A: sees only contract A');

-- 2. Site supervisor raises a back charge; employee and subcontractor cannot see subcontracts
select pg_temp.only_role(pg_temp.ctx('u2'), 'SS');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), $q$select count(*) from subcontracts where subcontract_no like 'RLS-SC-%'$q$) = 2, 'SS: lists subcontracts (Daily Reporting picker)');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('insert into subcontract_back_charges (subcontract_id, charge_no, description, category) values (%L, %L, %L, %L)', pg_temp.ctx('sA'), 'RLS-BC-1', 'test', 'rework')) = 1, 'SS: raises a back charge');
select pg_temp.ok((select project_id = pg_temp.ctx('pA') from public.subcontract_back_charges where charge_no = 'RLS-BC-1'), 'back charge project_id filled from the subcontract');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('update subcontracts set subcontract_no = subcontract_no where id = %L', pg_temp.ctx('sA'))) = 0, 'SS: cannot change a subcontract');
select pg_temp.only_role(pg_temp.ctx('u2'), 'L6');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), 'select count(*) from subcontracts') = 0, 'L6: no subcontracts');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('insert into subcontract_back_charges (subcontract_id, charge_no, description, category) values (%L, %L, %L, %L)', pg_temp.ctx('sA'), 'RLS-BC-2', 'test', 'rework')) = -1, 'L6: cannot raise a back charge');
select pg_temp.only_role(pg_temp.ctx('u2'), 'EXT-SUB');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), 'select count(*) from subcontracts') = 0, 'EXT-SUB: no subcontracts (D5)');
select pg_temp.only_role(pg_temp.ctx('u2'), 'SYSADMIN');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), 'select count(*) from contract_register') = 0, 'SYSADMIN: no contracts (D6)');

-- 3. Planning engineer raises an EOT notice; other engineers only read
select pg_temp.only_role(pg_temp.ctx('u2'), 'PE');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('insert into contractual_notices (contract_id, notice_no, notice_type, title, description, deadline_date) values (%L, %L, %L, %L, %L, current_date + 14)', pg_temp.ctx('cA'), 'RLS-N-1', 'extension_of_time', 'EOT', 'test')) = 1, 'PE: raises an EOT notice');
select pg_temp.ok((select project_id = pg_temp.ctx('pA') from public.contractual_notices where notice_no = 'RLS-N-1'), 'notice project_id filled from the contract');
select pg_temp.only_role(pg_temp.ctx('u2'), 'L4');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), $q$select count(*) from contractual_notices where notice_no = 'RLS-N-1'$q$) = 1, 'L4: reads notices');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('insert into contractual_notices (contract_id, notice_no, notice_type, title, description, deadline_date) values (%L, %L, %L, %L, %L, current_date + 14)', pg_temp.ctx('cA'), 'RLS-N-2', 'notice_of_delay', 'Delay', 'test')) = -1, 'L4: cannot raise a notice');

-- 4. Document controller files correspondence
select pg_temp.only_role(pg_temp.ctx('u2'), 'DC');
select pg_temp.ok(public.qs_can(pg_temp.ctx('pA'), 'contract_admin', 'correspondence', 'can_create') = false, 'qs_can without sign-in is false');
select pg_temp.sign_in(pg_temp.ctx('u2'));
select pg_temp.ok(public.qs_has_permission('contract_admin', 'correspondence', 'can_create'), 'DC: creates correspondence');
select pg_temp.ok(not public.qs_has_permission('contract_admin', 'contract_register', 'view'), 'DC: no contract register');
select pg_temp.sign_in(null);

do $$ begin raise notice 'ALL QS SUBCONTRACT AND CONTRACT RLS TESTS PASSED'; end $$;
rollback;
