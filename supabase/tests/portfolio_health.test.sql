-- Project dashboard, project health table: portfolio_health() and portfolio_health_settings test.
--   docker exec -i supabase_db_dcos-system psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/portfolio_health.test.sql
-- One transaction, rolled back. "PORTFOLIO HEALTH TESTS PASSED" means success.
begin;

create or replace function pg_temp.ok(p_cond boolean, p_label text) returns void language plpgsql as $$
begin
  if p_cond is not true then raise exception 'TEST FAILED [%]', p_label; end if;
  raise notice 'ok   %', p_label;
end $$;

create temp table t_ctx (k text primary key, v text) on commit drop;
grant all on t_ctx to public;
insert into t_ctx select 'admin', id::text from public.profiles where public.is_admin(id) limit 1;
insert into t_ctx select 'plain', id::text from public.profiles where not public.is_admin(id) limit 1;

-- three projects: an active delivery project, a tender, an archived one
insert into public.projects (project_code, project_name, project_type, project_status) values
  ('ZZ-PH-A', 'Health test active', 'awarded', 'active'),
  ('ZZ-PH-T', 'Health test tender', 'tender', 'draft'),
  ('ZZ-PH-X', 'Health test archived', 'awarded', 'archived');
insert into public.hse_incidents (project_id, incident_number, incident_type, description, status)
select id, 'ZZ-1', 'near_miss', 'test', 'reported' from public.projects where project_code = 'ZZ-PH-A';
insert into public.hse_incidents (project_id, incident_number, incident_type, description, status)
select id, 'ZZ-2', 'near_miss', 'test', 'closed' from public.projects where project_code = 'ZZ-PH-A';
insert into public.procurement_prs (project_id, pr_number, approval_status, status_changed_at)
select id, 'ZZ-PR-1', 'submitted', now() - interval '10 days' from public.projects where project_code = 'ZZ-PH-A';
insert into public.procurement_prs (project_id, pr_number, approval_status)
select id, 'ZZ-PR-2', 'draft' from public.projects where project_code = 'ZZ-PH-A';

create temp table h on commit drop as select public.portfolio_health() j;
create or replace function pg_temp.row_of(p_code text) returns jsonb language sql as $$
  select e from h, jsonb_array_elements(j->'projects') e where e->>'project_code' = p_code $$;

select pg_temp.ok(pg_temp.row_of('ZZ-PH-A') is not null, 'active delivery project is listed');
select pg_temp.ok(pg_temp.row_of('ZZ-PH-T') is null, 'tender is not listed');
select pg_temp.ok(pg_temp.row_of('ZZ-PH-X') is null, 'archived project is not listed');
select pg_temp.ok((pg_temp.row_of('ZZ-PH-A')->>'hse_open')::int = 1, 'only reported or investigating incidents count as open');
select pg_temp.ok((pg_temp.row_of('ZZ-PH-A')->>'pending_approvals')::int = 1, 'only submitted PRs count as pending approvals (draft does not)');
select pg_temp.ok((pg_temp.row_of('ZZ-PH-A')->>'oldest_pending_days')::int = 10, 'oldest waiting approval is 10 days');
select pg_temp.ok((pg_temp.row_of('ZZ-PH-A')->>'tasks')::int = (select count(*) from public.wbs_tasks t join public.projects p on p.id = t.project_id where p.project_code = 'ZZ-PH-A'), 'task count matches');
select pg_temp.ok((select count(*) from h, jsonb_array_elements(j->'projects') e) = (select count(*) from public.projects where project_type <> 'tender' and project_status in ('pending_approval','active','on_hold')), 'every current delivery project, no others');
select pg_temp.ok(jsonb_typeof((select j->'settings' from h)) = 'object' and (select (j->'settings'->>'spi_amber')::numeric from h) = 0.95, 'settings are returned with the default SPI limit');
select pg_temp.ok(jsonb_array_length(public.portfolio_health(gen_random_uuid())->'projects') = 0, 'manager filter with an unknown manager is empty');

-- settings rules
select pg_temp.ok((select count(*) from public.portfolio_health_settings) = 1, 'exactly one settings row');
do $$ begin
  begin update public.portfolio_health_settings set spi_red = 0.99;
  exception when check_violation then raise notice 'ok   critical SPI limit cannot be looser than amber'; return; end;
  raise exception 'TEST FAILED [critical SPI limit looser than amber was accepted]';
end $$;
do $$ begin
  begin insert into public.portfolio_health_settings (id) values (false);
  exception when check_violation then raise notice 'ok   a second settings row is refused'; return; end;
  raise exception 'TEST FAILED [second settings row accepted]';
end $$;

select pg_temp.ok(jsonb_array_length(public.portfolio_health(null, 'internal')->'projects') = (select count(*) from public.projects where project_type = 'internal' and project_status in ('pending_approval','active','on_hold')), 'type filter internal lists only internal projects');
select pg_temp.ok(jsonb_array_length(public.portfolio_health(null, 'tender')->'projects') = 0, 'type filter tender lists nothing (tenders are never listed)');
select pg_temp.ok((select count(*) from jsonb_array_elements(public.portfolio_health(null, 'awarded')->'projects') e where e->>'project_code' = 'ZZ-PH-A') = 1, 'type filter awarded keeps the awarded test project');

select pg_temp.ok(not has_function_privilege('anon', 'public.portfolio_health(uuid, text)', 'execute'), 'anon cannot execute');
select pg_temp.ok((select not prosecdef from pg_proc where proname = 'portfolio_health'), 'security invoker, so RLS applies');

-- who may change the rules
select set_config('request.jwt.claims', json_build_object('sub', (select v from t_ctx where k = 'plain'), 'role', 'authenticated')::text, true);
set local role authenticated;
create temp table u1 on commit drop as
  with x as (update public.portfolio_health_settings set spi_amber = 0.9 returning 1) select count(*) n from x;
select pg_temp.ok((select n from u1) = 0, 'a user who is not an admin cannot change the rules');
reset role;

select set_config('request.jwt.claims', json_build_object('sub', (select v from t_ctx where k = 'admin'), 'role', 'authenticated')::text, true);
set local role authenticated;
create temp table u2 on commit drop as
  with x as (update public.portfolio_health_settings set spi_amber = 0.9 returning updated_by) select count(*) n, min(updated_by::text) by_ from x;
select pg_temp.ok((select n from u2) = 1, 'an admin can change the rules');
select pg_temp.ok((select by_ from u2) = (select v from t_ctx where k = 'admin'), 'the change records who made it');
reset role;

do $$ begin raise notice 'PORTFOLIO HEALTH TESTS PASSED'; end $$;
rollback;
