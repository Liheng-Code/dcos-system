-- QS RBAC step 2 (20261209110000): Tender & Estimate row-level security tests.
--   docker exec -i supabase_db_dcos-system psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/qs_tender_rls.test.sql
-- One transaction, rolled back. "ALL QS TENDER RLS TESTS PASSED" means success.
-- Borrows two users with no roles and the two tenders with the most BOQ lines; changes nothing that stays.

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
create or replace function pg_temp.has(p_user uuid, p_action text, p_field text) returns boolean language plpgsql as $$
declare r boolean;
begin
  perform pg_temp.sign_in(p_user);
  r := public.qs_has_permission('tender', p_action, p_field);
  perform pg_temp.sign_in(null);
  return r;
end $$;

insert into t_ctx values
  ('u1', '8838df3f-7bec-475a-9c5e-d533fdd5fe91'),
  ('u2', 'ec389f01-dd9c-4f84-9cb1-ee268ea9cfc0'),
  ('tA', (select tender_id from public.tender_boq_items group by 1 order by count(*) desc limit 1)),
  ('tB', (select tender_id from public.tender_boq_items group by 1 order by count(*) desc offset 1 limit 1));
insert into t_ctx values
  ('pA', public.qs_tender_project(pg_temp.ctx('tA'))),
  ('pB', public.qs_tender_project(pg_temp.ctx('tB')));

select pg_temp.ok(pg_temp.ctx('pA') is not null and pg_temp.ctx('pB') is not null and pg_temp.ctx('pA') <> pg_temp.ctx('pB'), 'two tenders on two projects');

-- 1. QS company scope: both tenders, can add a clarification
select pg_temp.only_role(pg_temp.ctx('u1'), 'QS');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u1'), format('select count(*) from tender_boq_items where tender_id = %L', pg_temp.ctx('tA'))) > 0, 'QS company: tender A BOQ');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u1'), format('select count(*) from tender_boq_items where tender_id = %L', pg_temp.ctx('tB'))) > 0, 'QS company: tender B BOQ');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u1'), format('insert into tender_clarifications (tender_id, query_no, question) values (%L, %L, %L)', pg_temp.ctx('tA'), 'RLS-T1', 'test')) = 1, 'QS company: adds a clarification');

-- 2. QS project scope (project of tender A): A only
select pg_temp.only_role(pg_temp.ctx('u1'), 'QS', pg_temp.ctx('pA'));
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u1'), format('select count(*) from tender_boq_items where tender_id = %L', pg_temp.ctx('tA'))) > 0, 'QS project A: tender A BOQ');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u1'), format('select count(*) from tender_boq_items where tender_id = %L', pg_temp.ctx('tB'))) = 0, 'QS project A: no tender B BOQ');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u1'), format('select count(*) from tender_register where id = %L', pg_temp.ctx('tB'))) = 0, 'QS project A: no tender B in the register');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u1'), format('insert into tender_clarifications (tender_id, query_no, question) values (%L, %L, %L)', pg_temp.ctx('tB'), 'RLS-T2', 'test')) = -1, 'QS project A: cannot add a clarification on tender B');

-- 3. Planning engineer: reads tender BOQ (BOQ to Programme), cannot change it
select pg_temp.only_role(pg_temp.ctx('u2'), 'PE');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('select count(*) from tender_boq_items where tender_id = %L', pg_temp.ctx('tA'))) > 0, 'PE: reads tender BOQ');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('update tender_boq_items set description = description where tender_id = %L', pg_temp.ctx('tA'))) = 0, 'PE: tender BOQ update touches no rows');
select pg_temp.ok(not pg_temp.has(pg_temp.ctx('u2'), 'tender_bid_approval', 'approve'), 'PE: does not approve bids');

-- 4. Externals, viewer, system admin
select pg_temp.only_role(pg_temp.ctx('u2'), 'EXT-SUB');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), 'select count(*) from tender_sub_quotes') = 0, 'EXT-SUB: no sub quotes (D5)');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), 'select count(*) from tender_boq_items') = 0, 'EXT-SUB: no tender BOQ (D5)');
select pg_temp.only_role(pg_temp.ctx('u2'), 'EXT-CLT');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), 'select count(*) from tender_boq_items') = 0, 'EXT-CLT: no tender BOQ (D5)');
select pg_temp.only_role(pg_temp.ctx('u2'), 'VIEW');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), 'select count(*) from tender_register') > 0, 'VIEW: sees the tender register');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), 'select count(*) from tender_boq_items') = 0, 'VIEW: no tender pricing (D6)');
select pg_temp.only_role(pg_temp.ctx('u2'), 'SYSADMIN');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), 'select count(*) from tender_boq_items') = 0, 'SYSADMIN: no tender pricing (D6)');

-- 5. QS approves bids; engineers do not
select pg_temp.only_role(pg_temp.ctx('u2'), 'L5');
select pg_temp.ok(not pg_temp.has(pg_temp.ctx('u2'), 'tender_bid_approval', 'approve'), 'L5: does not approve bids');
select pg_temp.only_role(pg_temp.ctx('u2'), 'QS');
select pg_temp.ok(pg_temp.has(pg_temp.ctx('u2'), 'tender_bid_approval', 'approve'), 'QS: approves bids');

-- 6. Quick project create: an employee with no tender permission registers a tender and reads it back
select pg_temp.only_role(pg_temp.ctx('u2'), 'L6');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('insert into tender_register (project_id, tender_no, title, tender_type) values (%L, %L, %L, %L)', pg_temp.ctx('pA'), 'RLS-TEST-001', 'RLS test', 'open')) = 1, 'L6: registers a tender for a new project');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), $q$select count(*) from tender_register where tender_no = 'RLS-TEST-001'$q$) = 1, 'L6: reads back the tender it created');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), $q$select count(*) from tender_register where tender_no <> 'RLS-TEST-001'$q$) = 0, 'L6: sees no other tenders');
select pg_temp.ok((select created_by = pg_temp.ctx('u2') from public.tender_register where tender_no = 'RLS-TEST-001'), 'created_by defaults to the signed-in user');

do $$ begin raise notice 'ALL QS TENDER RLS TESTS PASSED'; end $$;
rollback;
