-- Project dashboard, needs-attention feed: portfolio_attention() test.
--   docker exec -i supabase_db_dcos-system psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/portfolio_attention.test.sql
-- One transaction, rolled back. "PORTFOLIO ATTENTION TESTS PASSED" means success.
begin;

create or replace function pg_temp.ok(p_cond boolean, p_label text) returns void language plpgsql as $$
begin
  if p_cond is not true then raise exception 'TEST FAILED [%]', p_label; end if;
  raise notice 'ok   %', p_label;
end $$;

insert into public.projects (project_code, project_name, project_type, project_status) values
  ('ZZ-PA-A', 'Attention test active', 'awarded', 'active'),
  ('ZZ-PA-T', 'Attention test tender', 'tender', 'draft');

-- purchase requests of 3 (too young), 10 (amber) and 20 days (red) waiting; one draft; one on the tender
insert into public.procurement_prs (project_id, pr_number, approval_status, status_changed_at)
select p.id, v.n, v.s, now() - v.d * interval '1 day'
from public.projects p, (values ('ZZ-PR-3', 'submitted', 3), ('ZZ-PR-10', 'submitted', 10), ('ZZ-PR-20', 'under_budget_review', 20), ('ZZ-PR-D', 'draft', 40)) v(n, s, d)
where p.project_code = 'ZZ-PA-A';
insert into public.procurement_prs (project_id, pr_number, approval_status, status_changed_at)
select id, 'ZZ-PR-TENDER', 'submitted', now() - interval '60 days' from public.projects where project_code = 'ZZ-PA-T';

-- incidents: serious open, minor open, critical but closed
insert into public.hse_incidents (project_id, incident_number, incident_type, description, status, severity)
select p.id, v.n, 'near_miss', 'test', v.s, v.sev
from public.projects p, (values ('ZZ-H-SER', 'reported', 'serious'), ('ZZ-H-MIN', 'investigating', 'minor'), ('ZZ-H-CLS', 'closed', 'critical')) v(n, s, sev)
where p.project_code = 'ZZ-PA-A';

create temp table a on commit drop as select public.portfolio_attention(100) j;
-- the database numbers PRs itself, so find the test requests by project and age
create or replace function pg_temp.item(p_ref text) returns jsonb language sql as $$
  select e from a, jsonb_array_elements(j->'items') e
  where e->>'project_code' = 'ZZ-PA-A'
    and case when p_ref like 'ZZ-PR-%' then e->>'kind' = 'approval' and (e->>'age_days')::int = substr(p_ref, 7)::int
             else e->>'ref' = p_ref end $$;

select pg_temp.ok(pg_temp.item('ZZ-PR-3') is null, 'a request waiting less than the amber limit is not listed');
select pg_temp.ok(pg_temp.item('ZZ-PR-10')->>'level' = 'amber', 'a request waiting 10 days is at risk');
select pg_temp.ok(pg_temp.item('ZZ-PR-20')->>'level' = 'red', 'a request waiting 20 days is critical');
select pg_temp.ok((pg_temp.item('ZZ-PR-20')->>'age_days')::int = 20, 'age is counted in days');
select pg_temp.ok((select count(*) from a, jsonb_array_elements(j->'items') e where e->>'project_code' = 'ZZ-PA-A' and e->>'kind' = 'approval') = 2, 'a draft request is not waiting for approval');
select pg_temp.ok((select count(*) from a, jsonb_array_elements(j->'items') e where e->>'project_code' = 'ZZ-PA-T') = 0, 'tender projects are not included');
select pg_temp.ok(pg_temp.item('ZZ-H-SER')->>'level' = 'red', 'a serious open incident is critical');
select pg_temp.ok(pg_temp.item('ZZ-H-MIN')->>'level' = 'amber', 'a minor open incident is at risk');
select pg_temp.ok(pg_temp.item('ZZ-H-CLS') is null, 'a closed incident is not listed');

select pg_temp.ok((j->>'total')::int = (j->>'red')::int + (j->>'amber')::int, 'total = critical + at risk') from a;
select pg_temp.ok((j->>'total')::int = jsonb_array_length(j->'items'), 'limit 100 returns every item') from a;
select pg_temp.ok((select bool_and(prev.red or not cur.red) from (
    select (e->>'level' = 'red') red, ord from a, jsonb_array_elements(j->'items') with ordinality t(e, ord)) cur
  join (select (e->>'level' = 'red') red, ord from a, jsonb_array_elements(j->'items') with ordinality t(e, ord)) prev on prev.ord = cur.ord - 1),
  'critical items come before at-risk items') ;
select pg_temp.ok(jsonb_array_length(public.portfolio_attention(2)->'items') = 2, 'the limit is applied');
select pg_temp.ok((public.portfolio_attention(2)->>'total')::int = (select (j->>'total')::int from a), 'total ignores the limit');
select pg_temp.ok(jsonb_array_length(public.portfolio_attention(0)->'items') = 1, 'a limit below 1 still returns one item');

-- the day limits come from the settings
update public.portfolio_health_settings set approval_days_amber = 2, approval_days_red = 5;
select pg_temp.ok((select count(*) from jsonb_array_elements(public.portfolio_attention(100)->'items') e where e->>'project_code' = 'ZZ-PA-A' and e->>'kind' = 'approval' and (e->>'age_days')::int = 3) = 1, 'lowering the amber limit lists the 3-day request');
update public.portfolio_health_settings set approval_days_amber = 30, approval_days_red = 40;
select pg_temp.ok((select count(*) from jsonb_array_elements(public.portfolio_attention(100)->'items') e where e->>'project_code' = 'ZZ-PA-A' and e->>'kind' = 'approval') = 0, 'raising the limits drops the 20-day request');

select pg_temp.ok((public.portfolio_attention(100, gen_random_uuid(), null)->>'total')::int = 0, 'manager filter with an unknown manager is empty');
select pg_temp.ok((public.portfolio_attention(100, null, 'internal')->>'total')::int = 0, 'type filter internal drops the awarded test project');
select pg_temp.ok((public.portfolio_attention(100, null, 'awarded')->>'total')::int >= 1, 'type filter awarded keeps the awarded test project');

select pg_temp.ok(not has_function_privilege('anon', 'public.portfolio_attention(integer, uuid, text)', 'execute'), 'anon cannot execute');
select pg_temp.ok((select not prosecdef from pg_proc where proname = 'portfolio_attention'), 'security invoker, so RLS applies');

do $$ begin raise notice 'PORTFOLIO ATTENTION TESTS PASSED'; end $$;
rollback;
