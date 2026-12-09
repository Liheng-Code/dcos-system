-- QS RBAC step 4 (20261209130000): QS library row-level security tests.
--   docker exec -i supabase_db_dcos-system psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/qs_libraries_rls.test.sql
-- One transaction, rolled back. "ALL QS LIBRARY RLS TESTS PASSED" means success.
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
  ('pA', (select id from public.projects order by created_at limit 1)),
  ('el', (select id from public.qs_element_library limit 1));

-- 1. QS assigned to one project still uses the company libraries
select pg_temp.only_role(pg_temp.ctx('u1'), 'QS', pg_temp.ctx('pA'));
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u1'), 'select count(*) from qs_element_library') > 0, 'QS (one project): reads the element library');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u1'), format('update qs_element_library set updated_at = updated_at where id = %L', pg_temp.ctx('el'))) = 1, 'QS (one project): edits the element library');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u1'), 'select count(*) from tender_cost_databases') > 0, 'QS: reads the Cost Database');

-- 2. Engineer edits libraries but does not delete
select pg_temp.only_role(pg_temp.ctx('u2'), 'L5');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('update qs_element_library set updated_at = updated_at where id = %L', pg_temp.ctx('el'))) = 1, 'L5: edits the element library');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('delete from qs_element_library where id = %L', pg_temp.ctx('el'))) = 0, 'L5: cannot delete library rows');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), 'update tender_cost_databases set name = name') = 0, 'L5: cannot change a Cost Database snapshot');

-- 3. Employee reads but does not change; reference lists are open to read
select pg_temp.only_role(pg_temp.ctx('u2'), 'L6');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), 'select count(*) from qs_element_library') > 0, 'L6: reads the element library');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('update qs_element_library set updated_at = updated_at where id = %L', pg_temp.ctx('el'))) = 0, 'L6: cannot edit the element library');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), 'update dwl_material_categories set name = name') = 0, 'L6: cannot edit material categories');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), 'select count(*) from qs_cost_divisions') > 0, 'L6: reads CSI divisions');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), 'select count(*) from tender_cost_databases') = 0, 'L6: no Cost Database');

-- 4. Externals and system admin
select pg_temp.only_role(pg_temp.ctx('u2'), 'EXT-CON');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), 'select count(*) from qs_element_library') = 0, 'EXT-CON: no priced libraries (D5)');
select pg_temp.only_role(pg_temp.ctx('u2'), 'SYSADMIN');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), 'select count(*) from qs_description_library') = 0, 'SYSADMIN: no priced libraries (D6)');

-- 5. PO maintains supplier prices; no role without a grant sees the Cost Database
select pg_temp.only_role(pg_temp.ctx('u2'), 'PO');
select pg_temp.sign_in(pg_temp.ctx('u2'));
select pg_temp.ok(public.qs_has_any_permission('qs', 'cost_library', 'edit'), 'PO: edits the cost library');
select pg_temp.ok(not public.qs_has_any_permission('qs', 'qs_libraries', 'edit'), 'PO: does not edit QS libraries');
select pg_temp.sign_in(null);

do $$ begin raise notice 'ALL QS LIBRARY RLS TESTS PASSED'; end $$;
rollback;
