-- WP2 Company and reference data: database tests.
--   docker exec -i supabase_db_dcos-construction psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/core_company_reference.test.sql
-- One transaction, rolled back. "ALL COMPANY REFERENCE TESTS PASSED" means success.
-- Uses its own test company, so it runs on any database with the WP1 and WP2 migrations (and WP3, if present).

begin;

create temp table t_ctx (k text primary key, v uuid) on commit drop;
grant all on t_ctx to public;

create or replace function pg_temp.ctx(p text) returns uuid language sql as $$ select v from t_ctx where k = p $$;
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
-- Run a statement as a signed-in user under RLS; returns rows touched or counted, -1 when refused.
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
  return n;
end $$;

do $$
declare v_company uuid; v_admin uuid := gen_random_uuid(); v_staff uuid := gen_random_uuid();
begin
  perform pg_temp.sign_in(null);
  insert into public.companies (name, code, document_prefix, project_code_prefix)
  values ('Reference Test Co', 'RTC', 'RTC', 'RTX') returning id into v_company;
  insert into auth.users (id, email, aud, role) values
    (v_admin, 'ref-test-admin@example.test', 'authenticated', 'authenticated'),
    (v_staff, 'ref-test-staff@example.test', 'authenticated', 'authenticated');
  delete from public.user_roles where user_id in (v_admin, v_staff);
  update public.profiles set role = 'viewer' where id in (v_admin, v_staff);
  insert into public.user_roles (user_id, role_code) values (v_admin, 'L0'), (v_staff, 'L6');
  insert into t_ctx values ('company', v_company), ('admin', v_admin), ('staff', v_staff);
  -- WP3: folders and sections name a real department of the company. Department and position codes are still
  -- unique across the database (older constraints), so existing ones get a temporary prefix first.
  if to_regprocedure('public.seed_company_org(uuid)') is not null then
    update public.departments set department_code = left('Z' || department_code, 16);
    update public.positions set position_code = left('Z' || position_code, 24);
    perform public.seed_company_org(v_company);
  end if;
end $$;

-- 1. The approved lists load exactly, once.
select pg_temp.ok(public.seed_company_reference(pg_temp.ctx('company')) = 59, 'seed loads 59 list entries');
select pg_temp.ok(public.seed_company_reference(pg_temp.ctx('company')) = 0, 'seed is idempotent');
select pg_temp.ok(
  (select string_agg(code, ',' order by sort_order) from public.reference_lists where company_id = pg_temp.ctx('company') and list_key = 'company_folder')
  = '00_ORGANIZATION,01_MANAGEMENT,02_BUSINESS,03_FINANCE,04_HR,05_POTENTIAL_PROJECTS,06_ACTIVE_PROJECTS,07_COMPLETED_PROJECTS,'
    '08_DESIGN,09_ENGINEERING,10_MEP,11_QUANTITY_SURVEYING,12_PLANNING,13_PROCUREMENT,14_CONSTRUCTION,15_QAQC_EHS,'
    '16_AI_DIGITAL,17_KNOWLEDGE,18_ARCHIVE,99_INBOX',
  'company folders match OPC-MGT-STD-001 Rev 01 Table 1');
select pg_temp.ok(
  (select string_agg(code, ',' order by sort_order) from public.reference_lists where company_id = pg_temp.ctx('company') and list_key = 'project_section')
  = '00_PROJECT_MANAGEMENT,01_CONTRACT_COMMERCIAL,02_ENGINEERING,03_PLANNING,04_PROCUREMENT,05_CONSTRUCTION,06_QS_COST_CONTROL,'
    '07_QAQC_EHS,08_DOCUMENT_CONTROL,09_FINANCE,10_PROGRESS_REPORTING,11_HANDOVER',
  'project sections match the project folder template');
select pg_temp.ok(
  (select string_agg(code, ',' order by sort_order) from public.reference_lists where company_id = pg_temp.ctx('company') and list_key = 'department_subfolder')
  = '01_POLICY_SOP,02_BUSINESS_PLAN,03_PLANNING,04_REPORT,05_STANDARD_DOCUMENT,06_REFERENCE_DOCUMENT,07_INTERNAL_SHARE,08_LIBRARY',
  'department subfolders match Table 2');
select pg_temp.ok(not exists (
  select 1 from public.reference_lists where company_id = pg_temp.ctx('company')
    and list_key in ('company_folder', 'project_section') and department_code is null
), 'every folder and section has an owning department');

-- 2. Numbering: format, sequence, yearly reset, scopes, never reused.
select pg_temp.ok(public.numbering_format('{PREFIX}-{YYYY}-{NNN}', 2026, 7, '{"PREFIX":"DCOS"}') = 'DCOS-2026-007', 'format pads the running number');
select pg_temp.ok(public.numbering_format('EMP-{NNNN}', 2026, 12345, '{}') = 'EMP-12345', 'format grows past the padding');
select pg_temp.expect_error($$select public.numbering_format('X-{AREA}-{NNN}', 2026, 1, '{}')$$, 'needs a value', 'format refuses a missing token');
do $$
declare v_year text := extract(year from now() at time zone 'Asia/Phnom_Penh')::text; c uuid := pg_temp.ctx('company');
begin
  perform pg_temp.ok(public.numbering_next(c, 'project') = 'RTX-' || v_year || '-001', 'first project ID');
  perform pg_temp.ok(public.numbering_next(c, 'project') = 'RTX-' || v_year || '-002', 'second project ID');
  perform pg_temp.ok(public.numbering_next(c, 'employee') = 'EMP-0001', 'first employee number');
  perform pg_temp.ok(public.numbering_next(c, 'client') = 'CLI-0001', 'first client code');
  perform pg_temp.ok(public.numbering_next(c, 'company_document', '{"area":"QS","type":"TMP"}') = 'RTC-QS-TMP-001', 'company document code');
  perform pg_temp.ok(public.numbering_next(c, 'company_document', '{"area":"qs","type":"tmp"}') = 'RTC-QS-TMP-002', 'scope is case-insensitive');
  perform pg_temp.ok(public.numbering_next(c, 'company_document', '{"area":"QS","type":"RPT"}') = 'RTC-QS-RPT-001', 'each area and type has its own counter');
  perform pg_temp.ok(
    public.numbering_next(c, 'project_document', jsonb_build_object('project', 'RTX-' || v_year || '-001', 'area', 'QS', 'type', 'RPT'))
    = 'RTX-' || v_year || '-001-QS-RPT-001', 'project document code');
  -- Yearly reset: last year's counter does not affect this year's.
  insert into public.numbering_counters (rule_id, period, scope_key, last_value)
  select id, (v_year::int - 1)::text, '', 40 from public.numbering_rules where company_id = c and entity = 'project';
  perform pg_temp.ok(public.numbering_next(c, 'project') = 'RTX-' || v_year || '-003', 'counter is per year');
end $$;
select pg_temp.expect_error($$select public.numbering_next(pg_temp.ctx('company'), 'company_document', '{"area":"QS"}')$$, 'needs a value for {TYPE}', 'missing scope is refused');
select pg_temp.expect_error($$update public.numbering_counters set last_value = 1 where rule_id in (select id from public.numbering_rules where company_id = pg_temp.ctx('company'))$$,
  'never go down', 'counters never go down');
select pg_temp.expect_error($$delete from public.numbering_counters where rule_id in (select id from public.numbering_rules where company_id = pg_temp.ctx('company'))$$,
  'never deleted', 'counters are never deleted');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('admin'), $$select count(*) from public.numbering_next(pg_temp.ctx('company'), 'client')$$) = -1,
  'browser users cannot issue numbers');

-- 3. Company rules.
select pg_temp.expect_error($$update public.companies set base_currency = 'usd' where id = pg_temp.ctx('company')$$, 'base_currency_check', 'currency must be an ISO code');
select pg_temp.expect_error($$insert into public.companies (name, code) values ('Dup', 'rtc')$$, 'companies_code_upper_key', 'company code is unique, any case');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('staff'), $$select count(*) from public.companies where id = pg_temp.ctx('company')$$) = 1, 'staff can read the company profile');

-- 4. Reference list permissions, no delete, audit.
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('staff'), $$select count(*) from public.reference_lists where company_id = pg_temp.ctx('company')$$) = 59, 'staff can read the lists');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('staff'), $$update public.reference_lists set label = 'X' where company_id = pg_temp.ctx('company')$$) <= 0, 'staff cannot change the lists');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('admin'), $$update public.reference_lists set label = 'Inbox (unfiled)' where company_id = pg_temp.ctx('company') and code = '99_INBOX'$$) = 1, 'manage_tenant holder can change a label');
select pg_temp.ok((select updated_by from public.reference_lists where company_id = pg_temp.ctx('company') and code = '99_INBOX') = pg_temp.ctx('admin'), 'updated_by is stamped by the database');
select pg_temp.ok(exists (
  select 1 from public.audit_events where table_name = 'reference_lists' and action = 'update' and actor_id = pg_temp.ctx('admin')
    and changed_fields @> array['label']
), 'the change is in the audit log');
select pg_temp.expect_error($$delete from public.reference_lists where company_id = pg_temp.ctx('company') and code = '99_INBOX'$$, 'never deleted', 'list entries are never deleted');

do $$ begin raise notice 'ALL COMPANY REFERENCE TESTS PASSED'; end $$;

rollback;
