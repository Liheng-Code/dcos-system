-- SYSADMIN holds Employee Master edit authority: is_hr() / is_hr_admin() inherit is_admin().
--   docker exec -i supabase_db_dcos-system psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/sysadmin_employee_master.test.sql
-- One transaction, rolled back. "SYSADMIN EMPLOYEE MASTER TESTS PASSED" means success.
begin;

create or replace function pg_temp.ok(p_cond boolean, p_label text) returns void language plpgsql as $$
begin
  if p_cond is not true then raise exception 'TEST FAILED [%]', p_label; end if;
  raise notice 'ok   %', p_label;
end $$;

create temp table t_ctx (k text primary key, v text) on commit drop;
grant all on t_ctx to public;

-- a user with no admin, HR_Manager or SYSADMIN authority at all
insert into t_ctx
select 'plain', p.id::text from public.profiles p
where not public.is_admin(p.id) and not public.is_hr(p.id) and coalesce(p.role, '') not in ('admin', 'HR_Manager')
limit 1;
insert into t_ctx select 'admin', id::text from public.profiles where public.is_admin(id) limit 1;
insert into t_ctx select 'company', company_id::text from public.role_assignments limit 1;
select pg_temp.ok((select count(*) from t_ctx) = 3, 'found a user without authority, an administrator and a company');

select pg_temp.ok(not public.is_hr((select v::uuid from t_ctx where k = 'plain')), 'before: the user is not HR');

insert into public.role_assignments (company_id, user_id, role_code, scope_type)
select (select v::uuid from t_ctx where k = 'company'), (select v::uuid from t_ctx where k = 'plain'), 'SYSADMIN', 'company';
select pg_temp.ok(public.is_hr((select v::uuid from t_ctx where k = 'plain')), 'a company SYSADMIN assignment makes the user HR (is_hr)');

-- is_hr_admin() reads auth.uid(), so call it as that user
select set_config('request.jwt.claims', json_build_object('sub', (select v from t_ctx where k = 'plain'), 'role', 'authenticated')::text, true);
set local role authenticated;
create temp table r1 on commit drop as select public.is_hr_admin() as v;
reset role;
select pg_temp.ok((select v from r1), 'a company SYSADMIN assignment makes the user HR admin (is_hr_admin)');

-- only an administrator may change SYSADMIN assignments, so the next steps run as one
select set_config('request.jwt.claims', json_build_object('sub', (select v from t_ctx where k = 'admin'), 'role', 'authenticated')::text, true);

-- the authority ends with the assignment
update public.role_assignments set valid_from = public.dcos_today() - 10, valid_to = public.dcos_today() - 1
where user_id = (select v::uuid from t_ctx where k = 'plain') and role_code = 'SYSADMIN';
select pg_temp.ok(not public.is_hr((select v::uuid from t_ctx where k = 'plain')), 'an expired SYSADMIN assignment gives no HR authority');
update public.role_assignments set valid_to = null, revoked_at = now()
where user_id = (select v::uuid from t_ctx where k = 'plain') and role_code = 'SYSADMIN';
select pg_temp.ok(not public.is_hr((select v::uuid from t_ctx where k = 'plain')), 'a revoked SYSADMIN assignment gives no HR authority');

-- a department-scoped SYSADMIN is not company-wide authority
insert into public.role_assignments (company_id, user_id, role_code, scope_type, department_id)
select (select v::uuid from t_ctx where k = 'company'), (select v::uuid from t_ctx where k = 'plain'), 'SYSADMIN', 'department', (select id from public.departments limit 1);
select pg_temp.ok(not public.is_hr((select v::uuid from t_ctx where k = 'plain')), 'a department-scoped SYSADMIN is not HR authority');

-- the Employee Master policies go through is_hr(), not raw role-code checks
select pg_temp.ok((select count(*) from pg_policies
                   where schemaname = 'public'
                     and tablename in ('employee_documents', 'employee_certifications', 'employee_master_history', 'employee_master_lists',
                                       'employee_document_checklist_items', 'employee_document_checklist_status')
                     and (coalesce(qual, '') || coalesce(with_check, '')) ilike '%user_roles%') = 0,
                  'Employee Master policies no longer check user_roles directly');
select pg_temp.ok((select count(*) from pg_policies
                   where schemaname = 'public' and tablename = 'employee_documents'
                     and (coalesce(qual, '') || coalesce(with_check, '')) ilike '%is_hr%') >= 3,
                  'employee_documents policies use is_hr()');

do $$ begin raise notice 'SYSADMIN EMPLOYEE MASTER TESTS PASSED'; end $$;
rollback;
