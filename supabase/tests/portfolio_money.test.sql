-- Project dashboard, company money summary: portfolio_money() test.
--   docker exec -i supabase_db_dcos-system psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/portfolio_money.test.sql
-- One transaction, rolled back. "PORTFOLIO MONEY TESTS PASSED" means success.
-- Uses currency CHF for its own figures, so existing data in other currencies does not matter.
begin;

create or replace function pg_temp.ok(p_cond boolean, p_label text) returns void language plpgsql as $$
begin
  if p_cond is not true then raise exception 'TEST FAILED [%]', p_label; end if;
  raise notice 'ok   %', p_label;
end $$;

create temp table t_ctx (k text primary key, v text) on commit drop;
grant all on t_ctx to public;

-- one user who may view QS claims and one who may not (found by asking the permission function itself)
do $$ declare r record; ok boolean; begin
  for r in select id from public.profiles loop
    perform set_config('request.jwt.claims', json_build_object('sub', r.id, 'role', 'authenticated')::text, true);
    set local role authenticated;
    select public.qs_has_permission('qs', 'claims', 'view') into ok;
    reset role;
    insert into t_ctx values (case when ok then 'can' else 'cannot' end, r.id::text) on conflict do nothing;
  end loop;
  -- The fixture below is set up without a signed-in user (project_status_guard).
  perform set_config('request.jwt.claims', '', true);
end $$;
select pg_temp.ok((select count(*) from t_ctx) = 2, 'found one user with and one without QS claims access');

insert into public.projects (project_code, project_name, project_type, project_status, currency, contract_value) values
  ('ZZ-PM-A', 'Money test A', 'awarded', 'active', 'CHF', 1000),
  ('ZZ-PM-B', 'Money test B', 'awarded', 'on_hold', 'CHF', 500),
  ('ZZ-PM-T', 'Money test tender', 'tender', 'draft', 'CHF', 99999),
  ('ZZ-PM-X', 'Money test archived', 'awarded', 'archived', 'CHF', 77777);

insert into public.qs_progress_claims (project_id, claim_number, period_start, period_end, status, certified_amount, paid_at)
select id, 1, current_date - 60, current_date - 31, 'paid', 300, now() - interval '5 days' from public.projects where project_code = 'ZZ-PM-A';
insert into public.qs_progress_claims (project_id, claim_number, period_start, period_end, status, certified_amount)
select id, 2, current_date - 30, current_date - 1, 'certified', 200 from public.projects where project_code = 'ZZ-PM-A';
insert into public.qs_progress_claims (project_id, claim_number, period_start, period_end, status, certified_amount)
select id, 3, current_date - 30, current_date - 1, 'submitted', 9999 from public.projects where project_code = 'ZZ-PM-A';

insert into public.qs_cost_transactions (project_id, transaction_type, description, total_cost, cost_date, currency)
select id, v.t, 'test', v.c, current_date, 'USD' from public.projects p, (values ('invoice', 120), ('timesheet', 30), ('po', 400)) v(t, c)
where p.project_code = 'ZZ-PM-A';

create or replace function pg_temp.chf(p_user text) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
  r := public.portfolio_money(6);
  reset role;
  return (select e from jsonb_array_elements(r->'by_currency') e where e->>'currency' = 'CHF');
end $$;

create temp table r_can on commit drop as select pg_temp.chf((select v from t_ctx where k = 'can')) j;
select pg_temp.ok((j->>'contract_value')::numeric = 1500, 'contract value adds current delivery projects only (no tender, no archived)') from r_can;
select pg_temp.ok((j->>'projects')::int = 2, 'two projects counted') from r_can;
select pg_temp.ok((j->>'certified')::numeric = 500, 'certified = certified and paid claims, not submitted ones') from r_can;
select pg_temp.ok((j->>'paid')::numeric = 300, 'paid = paid claims') from r_can;
select pg_temp.ok((j->>'cost_booked')::numeric = 150, 'cost booked excludes purchase-order commitments') from r_can;
select pg_temp.ok((j->>'committed')::numeric = 400, 'committed = purchase-order transactions') from r_can;
select pg_temp.ok(jsonb_array_length(j->'monthly') = 6, 'six months are returned') from r_can;
select pg_temp.ok((select (e->>'received')::numeric from r_can, jsonb_array_elements(j->'monthly') e
                   where e->>'month' = to_char(date_trunc('month', now() - interval '5 days'), 'YYYY-MM')) = 300, 'payment lands in the month it was received') from r_can;
select pg_temp.ok((select (e->>'cost')::numeric from r_can, jsonb_array_elements(j->'monthly') e
                   where e->>'month' = to_char(current_date, 'YYYY-MM')) = 150, 'cost lands in the current month') from r_can;
select pg_temp.ok((select e->>'month' from r_can, jsonb_array_elements(j->'monthly') e limit 1) < (select max(e->>'month') from r_can, jsonb_array_elements(j->'monthly') e), 'months run oldest to newest') from r_can;

-- a user without QS claims access sees no money at all
select set_config('request.jwt.claims', json_build_object('sub', (select v from t_ctx where k = 'cannot'), 'role', 'authenticated')::text, true);
set local role authenticated;
create temp table r_no on commit drop as select public.portfolio_money(6) j;
reset role;
select pg_temp.ok((j->>'allowed')::boolean is false, 'allowed is false without QS claims access') from r_no;
select pg_temp.ok(jsonb_array_length(j->'by_currency') = 0, 'no figures without QS claims access') from r_no;

select pg_temp.ok(not has_function_privilege('anon', 'public.portfolio_money(integer, uuid, text)', 'execute'), 'anon cannot execute');
select pg_temp.ok((select not prosecdef from pg_proc where proname = 'portfolio_money'), 'security invoker, so RLS applies');

do $$ begin raise notice 'PORTFOLIO MONEY TESTS PASSED'; end $$;
rollback;
