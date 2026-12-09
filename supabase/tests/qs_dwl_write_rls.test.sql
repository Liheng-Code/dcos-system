-- QS RBAC step 5 (20261209140000): permission checks on writes to the dwl_* cost library.
--   docker exec -i supabase_db_dcos-system psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/qs_dwl_write_rls.test.sql
-- One transaction, rolled back. "ALL QS DWL WRITE RLS TESTS PASSED" means success.
-- Borrows two users with no roles (same company as the cost library); changes nothing that stays.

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
  ('res', (select id from public.dwl_resources limit 1)),
  ('wi', (select id from public.dwl_work_items limit 1)),
  ('tenant', (select tenant_id from public.dwl_resources limit 1));

update public.profiles set company_id = pg_temp.ctx('tenant') where id in (pg_temp.ctx('u1'), pg_temp.ctx('u2'));
select pg_temp.ok((select count(*) from public.profiles where id in (pg_temp.ctx('u1'), pg_temp.ctx('u2')) and company_id = pg_temp.ctx('tenant')) = 2, 'test users are in the cost library company');

-- 1. Everyone internal still reads; only cost library editors change rates
select pg_temp.only_role(pg_temp.ctx('u2'), 'L6');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), 'select count(*) from dwl_resources') > 0, 'L6: reads resources');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('update dwl_resources set updated_at = updated_at where id = %L', pg_temp.ctx('res'))) = 0, 'L6: cannot change a resource');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('insert into dwl_resource_prices (tenant_id, resource_id, unit_price, valid_from, price_status, source_type) values (%L, %L, 1, current_date, %L, ''estimate'')', pg_temp.ctx('tenant'), pg_temp.ctx('res'), 'approved')) = -1, 'L6: cannot save an approved price');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('insert into dwl_price_submissions (tenant_id, resource_id, unit_price, valid_from, status) values (%L, %L, 1, current_date, %L)', pg_temp.ctx('tenant'), pg_temp.ctx('res'), 'draft')) = 1, 'L6: submits a price for approval');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('update dwl_work_items set updated_at = updated_at where id = %L', pg_temp.ctx('wi'))) = 0, 'L6: cannot change a work item');

-- 2. QS on one project changes the company library and saves approved prices
select pg_temp.only_role(pg_temp.ctx('u1'), 'QS', (select id from public.projects limit 1));
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u1'), format('update dwl_resources set updated_at = updated_at where id = %L', pg_temp.ctx('res'))) = 1, 'QS (one project): changes a resource');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u1'), format('insert into dwl_resource_prices (tenant_id, resource_id, unit_price, valid_from, price_status, source_type) values (%L, %L, 1, current_date, %L, ''estimate'')', pg_temp.ctx('tenant'), pg_temp.ctx('res'), 'approved')) = 1, 'QS: saves an approved price');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u1'), format('update dwl_work_items set updated_at = updated_at where id = %L', pg_temp.ctx('wi'))) = 1, 'QS: changes a work item');

-- 3. Procurement edits but does not delete; engineers read only
select pg_temp.only_role(pg_temp.ctx('u2'), 'PO');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('update dwl_resources set updated_at = updated_at where id = %L', pg_temp.ctx('res'))) = 1, 'PO: changes a resource');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('delete from dwl_resources where id = %L', pg_temp.ctx('res'))) = 0, 'PO: cannot delete a resource');
select pg_temp.only_role(pg_temp.ctx('u2'), 'L5');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('update dwl_resources set updated_at = updated_at where id = %L', pg_temp.ctx('res'))) = 0, 'L5: cannot change a resource');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), 'select count(*) from dwl_resources') > 0, 'L5: reads resources (Planning)');

-- 4. System admin and external roles change nothing
select pg_temp.only_role(pg_temp.ctx('u2'), 'SYSADMIN');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('update dwl_resources set updated_at = updated_at where id = %L', pg_temp.ctx('res'))) = 0, 'SYSADMIN: cannot change a resource (D6)');
select pg_temp.only_role(pg_temp.ctx('u2'), 'EXT-CON');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('update dwl_resources set updated_at = updated_at where id = %L', pg_temp.ctx('res'))) = 0, 'EXT-CON: cannot change a resource (D5)');

do $$ begin raise notice 'ALL QS DWL WRITE RLS TESTS PASSED'; end $$;
rollback;
