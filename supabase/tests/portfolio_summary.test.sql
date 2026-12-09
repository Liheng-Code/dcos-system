-- Project dashboard, All Projects view: portfolio_summary() database test.
--   docker exec -i supabase_db_dcos-system psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/portfolio_summary.test.sql
-- One transaction, rolled back. "PORTFOLIO SUMMARY TESTS PASSED" means success.
begin;

create or replace function pg_temp.ok(p_cond boolean, p_label text) returns void language plpgsql as $$
begin
  if p_cond is not true then raise exception 'TEST FAILED [%]', p_label; end if;
  raise notice 'ok   %', p_label;
end $$;

-- add one project of each kind so the counts are not all zero
insert into public.projects (project_code, project_name, project_type, project_status)
values ('ZZ-PS-T1', 'Portfolio test tender', 'tender', 'draft'),
       ('ZZ-PS-A1', 'Portfolio test awarded', 'awarded', 'active');
update public.projects set contract_value = 1000, currency = 'USD', progress_percentage = 40 where project_code = 'ZZ-PS-A1';

create temp table r on commit drop as select public.portfolio_summary() j;

select pg_temp.ok((j->'kpis'->>'total')::int = (select count(*) from public.projects), 'total = all projects') from r;
select pg_temp.ok((j->'kpis'->>'tender')::int = (select count(*) from public.projects where project_type = 'tender'), 'tender count') from r;
select pg_temp.ok((j->'kpis'->>'delivery')::int = (select count(*) from public.projects where project_type <> 'tender'), 'delivery count') from r;
select pg_temp.ok((j->'kpis'->>'tender')::int + (j->'kpis'->>'delivery')::int = (j->'kpis'->>'total')::int, 'tender + delivery = total') from r;
select pg_temp.ok((select coalesce(sum((e->>'count')::int), 0) from r, jsonb_array_elements(j->'status_mix') e)
                  = (j->'kpis'->>'delivery')::int, 'status mix adds up to delivery') from r;
select pg_temp.ok((select coalesce(sum((e->>'count')::int), 0) from r, jsonb_array_elements(j->'pipeline') e)
                  <= (j->'kpis'->>'tender')::int, 'pipeline never exceeds tender count') from r;
select pg_temp.ok(jsonb_array_length(j->'recent') between 1 and 10, 'recent has 1 to 10 rows') from r;
select pg_temp.ok((select (e->>'project_code') from r, jsonb_array_elements(j->'recent') e limit 1) in ('ZZ-PS-T1', 'ZZ-PS-A1'),
                  'newest project is first in recent') from r;
select pg_temp.ok(exists (select 1 from r, jsonb_array_elements(j->'value_by_currency') e
                          where e->>'currency' = 'USD' and (e->>'contract_value')::numeric >= 1000), 'contract value is summed by currency') from r;

select pg_temp.ok((public.portfolio_summary('tender')->'kpis'->>'delivery')::int = 0, 'type filter tender leaves no delivery projects');
select pg_temp.ok((public.portfolio_summary('awarded')->'kpis'->>'tender')::int = 0, 'type filter awarded leaves no tenders');
select pg_temp.ok((public.portfolio_summary(null, gen_random_uuid())->'kpis'->>'total')::int = 0, 'manager filter with an unknown manager is empty');

select pg_temp.ok(jsonb_typeof(j->'managers') = 'array', 'managers list is returned') from r;
select pg_temp.ok((select coalesce(sum((e->>'projects')::int), 0) from r, jsonb_array_elements(j->'managers') e)
                  = (select count(*) from public.projects where project_manager_id is not null), 'manager counts add up') from r;

-- the function runs as the caller, so it must not be open to anonymous callers
select pg_temp.ok(not has_function_privilege('anon', 'public.portfolio_summary(text, uuid)', 'execute'), 'anon cannot execute');
select pg_temp.ok(has_function_privilege('authenticated', 'public.portfolio_summary(text, uuid)', 'execute'), 'authenticated can execute');
select pg_temp.ok((select not prosecdef from pg_proc where proname = 'portfolio_summary'), 'security invoker, so RLS applies');

do $$ begin raise notice 'PORTFOLIO SUMMARY TESTS PASSED'; end $$;
rollback;
