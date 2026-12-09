-- QS RBAC step 6 (20261209150000): QTO leftovers row-level security tests.
--   docker exec -i supabase_db_dcos-system psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/qs_qto_leftovers_rls.test.sql
-- One transaction, rolled back. "ALL QTO LEFTOVER RLS TESTS PASSED" means success.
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
  ('tn', (select tenant_id from public.qto_document_register limit 1)),
  ('tA', (select id from public.tender_register where project_id is not null order by created_at limit 1)),
  ('tB', (select id from public.tender_register where project_id is not null order by created_at offset 1 limit 1)),
  ('it', (select id from public.qto_items where tenant_id is not null limit 1));
insert into t_ctx values
  ('pA', (select project_id from public.tender_register where id = pg_temp.ctx('tA'))),
  ('pB', (select project_id from public.tender_register where id = pg_temp.ctx('tB')));

select pg_temp.ok(pg_temp.ctx('pA') is not null and pg_temp.ctx('pB') is not null and pg_temp.ctx('pA') <> pg_temp.ctx('pB'), 'setup: two tenders on different projects');

-- The QTO document / drawing registers check the user's company (profiles.company_id).
update public.profiles set company_id = pg_temp.ctx('tn') where id in (pg_temp.ctx('u1'), pg_temp.ctx('u2'));

-- Fixture rows on both tenders (as postgres).
insert into public.qto_assumptions (tender_id, assumption_no, description) values
  (pg_temp.ctx('tA'), 'T-A-1', 'test A'), (pg_temp.ctx('tB'), 'T-B-1', 'test B');
insert into public.qto_packages (tender_id, package_code, building, discipline) values (pg_temp.ctx('tA'), 'T-PKG-A', 'B1', 'Arch'), (pg_temp.ctx('tB'), 'T-PKG-B', 'B1', 'Arch');
insert into public.qto_document_register (tender_id, document_no, title, tenant_id) values
  (pg_temp.ctx('tA'), 'T-DOC-A', 'test', pg_temp.ctx('tn'));

-- 1. No role: nothing
select pg_temp.only_role(pg_temp.ctx('u1'), 'L6');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u1'), 'select count(*) from qto_assumptions') = 0, 'L6: no QTO assumptions');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u1'), 'select count(*) from qto_audit_log') = 0, 'L6: no QTO audit log');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u1'), format('insert into qto_clarifications (tender_id, clarification_no, description) values (%L, %L, %L)', pg_temp.ctx('tA'), 'T-X', 'x')) = -1, 'L6: cannot add clarifications');

-- 2. QS company-wide: reads and writes, but cannot delete documents (matrix gives QS no D)
select pg_temp.only_role(pg_temp.ctx('u1'), 'QS');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u1'), 'select count(*) from qto_assumptions where assumption_no like ''T-%''') = 2, 'QS (company): reads assumptions on both tenders');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u1'), format('insert into qto_clarifications (tender_id, clarification_no, description) values (%L, %L, %L)', pg_temp.ctx('tA'), 'T-C-1', 'x')) = 1, 'QS: adds a clarification');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u1'), 'update qto_packages set status = status where package_code = ''T-PKG-A''') = 1, 'QS: edits a package');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u1'), 'delete from qto_packages where package_code = ''T-PKG-A''') = 0, 'QS: cannot delete a package');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u1'), 'select count(*) from qto_document_register where document_no = ''T-DOC-A''') = 1, 'QS: reads the document register');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u1'), 'delete from qto_document_register where document_no = ''T-DOC-A''') = 0, 'QS: cannot delete documents');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u1'), 'select count(*) from qto_audit_log') > 0, 'QS: reads the QTO audit log');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u1'), format('insert into qto_audit_log (table_name, record_id, action) values (%L, %L, %L)', 'qto_items', pg_temp.ctx('it'), 'TEST')) = 1, 'QS: writes an audit row as themself');
select pg_temp.ok((select changed_by from public.qto_audit_log where action = 'TEST') = pg_temp.ctx('u1'), 'audit row: changed_by defaults to the signed-in user');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u1'), format('insert into qto_audit_log (table_name, record_id, action, changed_by) values (%L, %L, %L, %L)', 'qto_items', pg_temp.ctx('it'), 'TEST2', pg_temp.ctx('u2'))) = -1, 'QS: cannot write an audit row as someone else');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u1'), format('insert into qto_reviews (qto_item_id, reviewer_id, decision) values (%L, %L, %L)', pg_temp.ctx('it'), pg_temp.ctx('u1'), 'comment')) = 1, 'QS: records a review as themself');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u1'), format('insert into qto_reviews (qto_item_id, reviewer_id, decision) values (%L, %L, %L)', pg_temp.ctx('it'), pg_temp.ctx('u2'), 'approve')) = -1, 'QS: cannot record a review for someone else');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u1'), 'update qto_reviews set comment = ''x''') = 0, 'QS: reviews are history (no update)');

-- 3. QS on project A only
select pg_temp.only_role(pg_temp.ctx('u1'), 'QS', pg_temp.ctx('pA'));
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u1'), 'select count(*) from qto_assumptions where assumption_no like ''T-%''') = 1, 'QS (project A): reads only project A assumptions');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u1'), 'update qto_assumptions set status = status where assumption_no = ''T-B-1''') = 0, 'QS (project A): cannot edit project B');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u1'), 'update qto_assumptions set status = status where assumption_no = ''T-A-1''') = 1, 'QS (project A): edits project A');

-- 4. Director deletes; externals and system admin see nothing (D5 / D6)
select pg_temp.only_role(pg_temp.ctx('u2'), 'L1');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), 'delete from qto_document_register where document_no = ''T-DOC-A''') = 1, 'L1: deletes a document');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), 'delete from qto_packages where package_code = ''T-PKG-B''') = 1, 'L1: deletes a package');
select pg_temp.only_role(pg_temp.ctx('u2'), 'EXT-CLT');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), 'select count(*) from qto_packages') = 0, 'EXT-CLT: no QTO packages (D5)');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), 'select count(*) from qto_drawing_register') = 0, 'EXT-CLT: no QTO drawings (D5)');
select pg_temp.only_role(pg_temp.ctx('u2'), 'VIEW');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), 'select count(*) from qto_assumptions') = 0, 'VIEW: no QTO (D6)');

-- 5. Nothing left open
select pg_temp.ok((select count(*) from pg_policies where schemaname = 'public' and tablename like 'qto%' and (qual = 'true' or with_check = 'true')) = 0, 'no QTO policy is open to every signed-in user');

do $$ begin raise notice 'ALL QTO LEFTOVER RLS TESTS PASSED'; end $$;
rollback;
