-- QS RBAC step 1 (20261209100000): Cost Control row-level security tests.
--   docker exec -i supabase_db_dcos-system psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/qs_cost_control_rls.test.sql
-- One transaction, rolled back. "ALL QS COST CONTROL RLS TESTS PASSED" means success.
-- Borrows two users with no roles and the two projects with the most BOQ lines; changes nothing that stays.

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
  perform pg_temp.sign_in(null);
  return n;
end $$;
-- Give a user exactly one role: revoke the rest (rolled back at the end).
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
  ('pA', (select project_id from public.qs_boq_items group by 1 order by count(*) desc limit 1)),
  ('pB', (select project_id from public.qs_boq_items group by 1 order by count(*) desc offset 1 limit 1));

select pg_temp.ok(pg_temp.ctx('pA') is not null and pg_temp.ctx('pB') is not null, 'two projects with BOQ lines');

-- 1. QS at company scope sees both projects' BOQ and can add a section
select pg_temp.only_role(pg_temp.ctx('u1'), 'QS');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u1'), format('select count(*) from qs_boq_items where project_id = %L', pg_temp.ctx('pA'))) > 0, 'QS company: sees project A BOQ');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u1'), format('select count(*) from qs_boq_items where project_id = %L', pg_temp.ctx('pB'))) > 0, 'QS company: sees project B BOQ');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u1'), format('insert into qs_boq_sections (project_id, section_code, title, seq) values (%L, %L, %L, 999)', pg_temp.ctx('pA'), 'ZZ-T', 'RLS test')) = 1, 'QS company: can add a BOQ section');
select pg_temp.ok((select count(*) from public.qs_audit_log where table_name = 'qs_boq_sections' and project_id = pg_temp.ctx('pA') and new_data ->> 'section_code' = 'ZZ-T') = 1, 'audit row carries project_id');

-- 2. QS at project scope (project A) sees A only
select pg_temp.only_role(pg_temp.ctx('u1'), 'QS', pg_temp.ctx('pA'));
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u1'), format('select count(*) from qs_boq_items where project_id = %L', pg_temp.ctx('pA'))) > 0, 'QS project A: sees project A BOQ');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u1'), format('select count(*) from qs_boq_items where project_id = %L', pg_temp.ctx('pB'))) = 0, 'QS project A: does not see project B BOQ');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u1'), format('insert into qs_boq_sections (project_id, section_code, title, seq) values (%L, %L, %L, 999)', pg_temp.ctx('pB'), 'ZZ-T2', 'RLS test')) = -1, 'QS project A: cannot add a section on project B');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u1'), 'select count(*) from qs_audit_log where project_id is not null and project_id <> ' || quote_literal(pg_temp.ctx('pA'))) = 0, 'QS project A: audit log limited to project A');

-- 3. Employee (L6), client (EXT-CLT), viewer (VIEW) and system admin (SYSADMIN) see no project commercial data
select pg_temp.only_role(pg_temp.ctx('u2'), 'L6');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), 'select count(*) from qs_boq_items') = 0, 'L6: no BOQ');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), 'select count(*) from qs_progress_claims') = 0, 'L6: no claims');
select pg_temp.only_role(pg_temp.ctx('u2'), 'EXT-CLT');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), 'select count(*) from qs_boq_items') = 0, 'EXT-CLT: no BOQ (D5)');
select pg_temp.only_role(pg_temp.ctx('u2'), 'VIEW');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), 'select count(*) from qs_boq_items') = 0, 'VIEW: no BOQ (D6)');
select pg_temp.only_role(pg_temp.ctx('u2'), 'SYSADMIN');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), 'select count(*) from qs_boq_items') = 0, 'SYSADMIN: no BOQ, no admin bypass (D6)');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), 'select count(*) from qs_audit_log') = 0, 'SYSADMIN: no QS audit log');

-- 4. Planning engineer (PE) reads the BOQ but cannot change it
select pg_temp.only_role(pg_temp.ctx('u2'), 'PE');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('select count(*) from qs_boq_items where project_id = %L', pg_temp.ctx('pA'))) > 0, 'PE: reads BOQ (BOQ to Programme)');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('update qs_boq_items set description = description where project_id = %L', pg_temp.ctx('pA'))) = 0, 'PE: BOQ update touches no rows');

-- 5. Internal cost/m²: Finance Manager yes, Accountant no (D4)
select pg_temp.only_role(pg_temp.ctx('u2'), 'FM');
select pg_temp.sign_in(pg_temp.ctx('u2'));
select pg_temp.ok(public.qs_has_permission('qs', 'cost_per_m2_internal', 'view'), 'FM: internal cost/m2');
select pg_temp.only_role(pg_temp.ctx('u2'), 'AC');
select pg_temp.sign_in(pg_temp.ctx('u2'));
select pg_temp.ok(not public.qs_has_permission('qs', 'cost_per_m2_internal', 'view'), 'AC: no internal cost/m2');
select pg_temp.only_role(pg_temp.ctx('u2'), 'QS');
select pg_temp.sign_in(pg_temp.ctx('u2'));
select pg_temp.ok(public.qs_has_permission('qs', 'claims', 'approve'), 'QS: approves claims (D3)');
select pg_temp.sign_in(null);

-- 6. Ledgers and notifications
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), 'delete from qs_retention_ledger') = 0, 'retention ledger: no one deletes');
select pg_temp.ok(pg_temp.as_user(pg_temp.ctx('u2'), format('insert into qs_notifications (record_type, record_id, event_type, recipient_id, title, message) values (%L, gen_random_uuid(), %L, %L, %L, %L)', 'claim', 'test', pg_temp.ctx('u2'), 't', 't')) = -1, 'notifications: users cannot insert');

-- 7. Child rows get project_id from the parent (D1)
do $$
declare v_claim uuid; v_item uuid;
begin
  select id into v_claim from public.qs_progress_claims where status = 'draft' limit 1;  -- R5: paid claims are locked
  if v_claim is null then raise notice 'skip child project_id test: no claims'; return; end if;
  insert into public.qs_claim_items (claim_id, description) values (v_claim, 'RLS test') returning id into v_item;
  perform pg_temp.ok((select i.project_id = c.project_id from public.qs_claim_items i join public.qs_progress_claims c on c.id = i.claim_id where i.id = v_item), 'claim item project_id filled from the claim');
end $$;

do $$ begin raise notice 'ALL QS COST CONTROL RLS TESTS PASSED'; end $$;
rollback;
