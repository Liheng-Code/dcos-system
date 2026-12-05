-- WP3 Departments and positions: database tests.
--   docker exec -i supabase_db_dcos-construction psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/core_departments_positions.test.sql
-- One transaction, rolled back. "ALL DEPARTMENT TESTS PASSED" means success.
-- Uses its own test company, so it runs on any database with the WP1 to WP3 migrations. Department codes are
-- and position codes are still unique across the whole database (older constraints), so existing ones get a temporary prefix
-- inside the transaction.

begin;

create temp table t_ctx (k text primary key, v uuid) on commit drop;
grant all on t_ctx to public;

create or replace function pg_temp.ctx(p text) returns uuid language sql as $$ select v from t_ctx where k = p $$;
create or replace function pg_temp.dept(p_code text) returns uuid language sql as $$
  select id from public.departments where company_id = pg_temp.ctx('company') and department_code = p_code $$;
create or replace function pg_temp.pos(p_code text) returns uuid language sql as $$
  select id from public.positions where company_id = pg_temp.ctx('company') and position_code = p_code $$;
create or replace function pg_temp.ok(p_cond boolean, p_label text) returns void language plpgsql as $$
begin
  if p_cond is not true then raise exception 'TEST FAILED [%]', p_label; end if;
  raise notice 'ok   %', p_label;
end $$;
create or replace function pg_temp.expect_error(p_sql text, p_like text, p_label text) returns void language plpgsql as $$
begin
  begin execute p_sql;
  exception when others then
    if sqlerrm not ilike '%' || p_like || '%' then raise exception 'TEST FAILED [%]: wrong error: %', p_label, sqlerrm; end if;
    raise notice 'ok   %', p_label; return;
  end;
  raise exception 'TEST FAILED [%]: expected an error containing "%"', p_label, p_like;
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

do $$
declare v_company uuid; v_other uuid; v_staff uuid := gen_random_uuid(); v_hr uuid := gen_random_uuid();
begin
  perform pg_temp.sign_in(null);
  update public.departments set department_code = left('Z' || department_code, 16);
  update public.positions set position_code = left('Z' || position_code, 24);
  insert into public.companies (name, code) values ('Org Test Co', 'OTC') returning id into v_company;
  insert into public.companies (name, code) values ('Other Test Co', 'OTH') returning id into v_other;
  insert into auth.users (id, email, aud, role) values
    (v_staff, 'org-test-staff@example.test', 'authenticated', 'authenticated'),
    (v_hr, 'org-test-hr@example.test', 'authenticated', 'authenticated');
  delete from public.user_roles where user_id in (v_staff, v_hr);
  update public.profiles set role = 'viewer' where id in (v_staff, v_hr);
  insert into public.user_roles (user_id, role_code) values (v_staff, 'L6'), (v_hr, 'HR_Manager');
  insert into t_ctx values ('company', v_company), ('other', v_other), ('staff', v_staff), ('hr', v_hr);
end $$;

-- 1. The approved organisation loads exactly, once.
select pg_temp.ok(public.seed_company_org(pg_temp.ctx('company')) = 15, 'seed loads 15 departments');
select pg_temp.ok(public.seed_company_org(pg_temp.ctx('company')) = 0, 'seed is idempotent');
select pg_temp.ok(
  (select string_agg(department_code, ',' order by sort_order) from public.departments where company_id = pg_temp.ctx('company'))
  = 'MGT,BD,TND,PMO,ENG,PLN,QS,PRC,CON,QHSE,FIN,HR,IT,DC,KM',
  'the 15 departments of ADR-001 D3');
select pg_temp.ok(
  (select string_agg(d.department_code || '>' || coalesce(p.department_code, '-'), ',' order by d.sort_order)
   from public.departments d left join public.departments p on p.id = d.parent_id
   where d.company_id = pg_temp.ctx('company'))
  = 'MGT>-,BD>MGT,TND>MGT,PMO>MGT,ENG>PMO,PLN>PMO,QS>MGT,PRC>MGT,CON>PMO,QHSE>MGT,FIN>MGT,HR>MGT,IT>MGT,DC>PMO,KM>MGT',
  'department reporting lines match plan section 4');
select pg_temp.ok(
  (select string_agg(m, ',' order by m) from public.departments, unnest(mcodes) m where company_id = pg_temp.ctx('company'))
  = 'M00,M01,M02,M03,M04,M05,M06,M07,M08,M09,M10,M11,M12,M13,M14,M15',
  'every module M00 to M15 has exactly one owning department');
select pg_temp.ok(not exists (
  select 1 from public.departments d left join public.positions p on p.id = d.head_position_id
  where d.company_id = pg_temp.ctx('company') and (p.id is null or p.department_id <> d.id)
), 'every department has a head position in that department');
select pg_temp.ok(
  (select string_agg(p.position_code || '>' || coalesce(b.position_code, '-'), ',' order by p.sort_order)
   from public.positions p left join public.positions b on b.id = p.reports_to_position_id
   where p.company_id = pg_temp.ctx('company'))
  = 'MGT-MD>-,BD-MGR>MGT-MD,TND-MGR>MGT-MD,PMO-PFM>MGT-MD,ENG-MGR>PMO-PFM,PLN-MGR>PMO-PFM,QS-MGR>MGT-MD,PRC-MGR>MGT-MD,'
    'CON-MGR>PMO-PFM,QHSE-MGR>MGT-MD,FIN-MGR>MGT-MD,HR-MGR>MGT-MD,IT-MGR>MGT-MD,DC-MGR>PMO-PFM,KM-MGR>MGT-MD',
  'position reporting lines follow the departments');
select pg_temp.ok((select authority_level from public.positions where id = pg_temp.pos('MGT-MD')) = 'L1', 'Managing Director is L1');

-- 2. Codes.
select pg_temp.expect_error($$insert into public.departments (company_id, department_code, department_name) values (pg_temp.ctx('company'), 'QS', 'Again')$$,
  'duplicate key', 'department code is unique in the company');
select pg_temp.expect_error($$insert into public.positions (department_id, position_code, position_name) values (pg_temp.dept('QS'), 'qs-mgr', 'Again')$$,
  'duplicate key', 'position code is unique in the company, any case');
select pg_temp.expect_error($$insert into public.departments (company_id, department_code, department_name) values (pg_temp.ctx('company'), 'BAD CODE', 'X')$$,
  'departments_code_format_check', 'department code format is checked');
insert into public.departments (company_id, department_code, department_name) values (pg_temp.ctx('company'), 'tst', 'Test');
select pg_temp.ok(pg_temp.dept('TST') is not null, 'codes are stored in capitals');
select pg_temp.expect_error($$update public.departments set mcodes = '{M16}' where id = pg_temp.dept('TST')$$,
  'departments_mcodes_check', 'M-codes must be M00 to M15');

-- 3. Same company, no loops, head position.
select pg_temp.expect_error($$update public.departments set parent_id = pg_temp.dept('ENG') where id = pg_temp.dept('MGT')$$,
  'own sub-department', 'no loops in the department tree');
select pg_temp.expect_error($$update public.positions set reports_to_position_id = pg_temp.pos('ENG-MGR') where id = pg_temp.pos('MGT-MD')$$,
  'reports to it', 'no loops in position reporting lines');
select pg_temp.expect_error($$insert into public.departments (company_id, department_code, department_name, parent_id) values (pg_temp.ctx('other'), 'OTX', 'X', pg_temp.dept('MGT'))$$,
  'same company', 'parent must be in the same company');
select pg_temp.expect_error($$insert into public.positions (company_id, department_id, position_code, position_name) values (pg_temp.ctx('other'), pg_temp.dept('QS'), 'QS-X', 'X')$$,
  'department''s company', 'a position belongs to its department''s company');
select pg_temp.expect_error($$update public.departments set head_position_id = pg_temp.pos('QS-MGR') where id = pg_temp.dept('FIN')$$,
  'must belong to the department', 'head position must be in the department');
select pg_temp.expect_error($$update public.positions set department_id = pg_temp.dept('FIN') where id = pg_temp.pos('QS-MGR')$$,
  'heads its department', 'a head position cannot move department');

-- 4. In use: never deleted, only inactive.
update public.profiles set department_id = pg_temp.dept('QS'), position_id = pg_temp.pos('QS-MGR') where id = pg_temp.ctx('staff');
select pg_temp.expect_error($$delete from public.departments where id = pg_temp.dept('QS')$$, 'it has staff', 'a department with staff cannot be deleted');
select pg_temp.expect_error($$delete from public.departments where id = pg_temp.dept('PMO')$$, 'cannot be deleted', 'a department with positions or sub-departments cannot be deleted');
select pg_temp.expect_error($$delete from public.positions where id = pg_temp.pos('QS-MGR')$$, 'staff hold it', 'a position held by staff cannot be deleted');
select pg_temp.expect_error($$delete from public.positions where id = pg_temp.pos('PMO-PFM')$$, 'cannot be deleted', 'a position others report to cannot be deleted');
update public.departments set is_active = false where id = pg_temp.dept('QS');
select pg_temp.ok((select not is_active from public.departments where id = pg_temp.dept('QS')), 'a department can be set inactive');
delete from public.departments where id = pg_temp.dept('TST');
select pg_temp.ok(pg_temp.dept('TST') is null, 'an unused department can be deleted');
select pg_temp.ok(exists (select 1 from public.audit_events where table_name = 'departments' and action = 'delete'
  and old_values ->> 'department_code' = 'TST'), 'the delete is in the audit log');

-- 5. Permissions, audit fields, company default.
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('staff'), $$select count(*) from public.departments where company_id = pg_temp.ctx('company')$$) = 15,
  'staff can read departments');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('staff'), $$update public.departments set department_name = 'X' where company_id = pg_temp.ctx('company')$$) <= 0,
  'staff cannot change departments');
update public.profiles set company_id = pg_temp.ctx('company') where id = pg_temp.ctx('hr');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('hr'), $$insert into public.departments (department_code, department_name) values ('SVC', 'Services')$$) = 1,
  'HR Manager can add a department');
select pg_temp.ok((select company_id = pg_temp.ctx('company') and created_by = pg_temp.ctx('hr') from public.departments where department_code = 'SVC'),
  'company and created_by are filled by the database');

-- 6. WP2 link: folders and sections name a real department.
select pg_temp.expect_error($$insert into public.reference_lists (company_id, list_key, code, label, department_code) values (pg_temp.ctx('company'), 'company_folder', '50_TEST', 'Test', 'NOPE')$$,
  'reference_lists_department_fkey', 'a folder must name a real department');

do $$ begin raise notice 'ALL DEPARTMENT TESTS PASSED'; end $$;

rollback;
