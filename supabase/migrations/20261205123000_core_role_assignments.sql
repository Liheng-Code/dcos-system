-- WP5 Roles and scoped permissions (Construction-DCOS v1.0, plan section 4 "Roles" and "Permissions").
--
-- Adds:
--   * roles PFM (Portfolio Manager), ENG (Engineer), FM (Finance Manager), VIEW (Viewer), SYSADMIN (System
--     Administrator); L6 is labelled "Employee".
--   * role_assignments: who holds which role, at what scope (company, department or project), from and to which date.
--     Existing user_roles rows are copied in as company scope. user_roles is kept and kept in step for the
--     functions and screens that still read it.
--   * has_permission(module, action, field) now reads valid company-scope assignments. Administrators keep
--     View, Create, Edit, Delete, Export and Configure, but no longer pass Submit, Approve or Reject.
--   * has_scoped_permission(module, action, field, project, department): adds project and department scope.
--   * Policies on project tables that call has_permission(...) with literal arguments and no sub-query are
--     switched to "company permission OR permission on this row's project" (tagged with a policy comment).
--     Every existing user has company scope after the copy, so nobody loses access.
--   * SYSADMIN can never hold Submit, Approve or Reject in role_permissions.
--
-- Additive only: nothing is dropped or renamed. Replays on an empty database.

-- ---------------------------------------------------------------------------------------------------------------
-- 1. Roles
-- ---------------------------------------------------------------------------------------------------------------
insert into public.roles (code, name, type, level, description) values
  ('PFM',      'Portfolio Manager',    'functional', null, 'All projects in the company (M03).'),
  ('ENG',      'Engineer',             'functional', null, 'Engineer on assigned projects.'),
  ('FM',       'Finance Manager',      'functional', null, 'Company finance.'),
  ('VIEW',     'Viewer',               'functional', null, 'View only, where assigned.'),
  ('SYSADMIN', 'System Administrator', 'functional', null, 'Configures the system. Never submits or approves.')
on conflict (code) do nothing;

update public.roles set name = 'Employee' where code = 'L6' and name = 'Staff';

-- Permissions for the new roles, copied from the nearest existing role. Only rows that are missing are added.
insert into public.role_permissions (role_code, module, action, view, can_create, edit, delete, submit, approve, reject,
                                     export, transmit, configure, reassign, scope)
select n.new_code, rp.module, rp.action, rp.view, rp.can_create, rp.edit, rp.delete, rp.submit, rp.approve, rp.reject,
       rp.export, rp.transmit, rp.configure, rp.reassign, rp.scope
from (values ('PFM', 'L2'), ('ENG', 'L5'), ('FM', 'AC')) as n(new_code, from_code)
join public.role_permissions rp on rp.role_code = n.from_code
on conflict (role_code, module, action) do nothing;

-- Finance Manager: approves where the accountant may submit, in the finance modules.
update public.role_permissions set approve = true, reject = true
where role_code = 'FM' and submit and (module like 'account%' or module like 'finance%');

-- Managing Director (owner decision 05 December 2026, option A): submits, approves and rejects everything any
-- business role may. Until WP5 the MD (also an administrator) got these through the administrator bypass, which
-- no longer covers approvals. Business roles = internal and functional roles except L0 and SYSADMIN.
with biz as (
  select rp.module, rp.action, bool_or(rp.submit) submit, bool_or(rp.approve) approve, bool_or(rp.reject) reject
  from public.role_permissions rp
  join public.roles r on r.code = rp.role_code
  where r.type in ('internal_level', 'functional') and r.code not in ('L0', 'L1', 'SYSADMIN')
  group by rp.module, rp.action
  having bool_or(rp.submit) or bool_or(rp.approve) or bool_or(rp.reject)
)
update public.role_permissions md
set view = true, submit = md.submit or biz.submit, approve = md.approve or biz.approve, reject = md.reject or biz.reject
from biz
where md.role_code = 'L1' and md.module = biz.module and md.action = biz.action
  and ((biz.submit and not md.submit) or (biz.approve and not md.approve) or (biz.reject and not md.reject));

insert into public.role_permissions (role_code, module, action, view, submit, approve, reject)
select 'L1', rp.module, rp.action, true, bool_or(rp.submit), bool_or(rp.approve), bool_or(rp.reject)
from public.role_permissions rp
join public.roles r on r.code = rp.role_code
where r.type in ('internal_level', 'functional') and r.code not in ('L0', 'L1', 'SYSADMIN')
group by rp.module, rp.action
having bool_or(rp.submit) or bool_or(rp.approve) or bool_or(rp.reject)
on conflict (role_code, module, action) do nothing;

-- Viewer: view only, for every module and action that any role may view.
insert into public.role_permissions (role_code, module, action, view)
select distinct 'VIEW', module, action, true from public.role_permissions where view and role_code <> 'VIEW'
on conflict (role_code, module, action) do nothing;

-- System Administrator: view everything, configure what any role may configure, and run user and tenant
-- administration. Never submit, approve or reject.
insert into public.role_permissions (role_code, module, action, view, configure)
select 'SYSADMIN', module, action, true, bool_or(configure)
from public.role_permissions where role_code <> 'SYSADMIN'
group by module, action
on conflict (role_code, module, action) do nothing;

update public.role_permissions
set view = true, can_create = true, edit = true, delete = true, export = true, configure = true
where role_code = 'SYSADMIN' and module = 'admin_config';

create or replace function public.role_permissions_no_sysadmin_approval()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.role_code = 'SYSADMIN' and (new.submit or new.approve or new.reject) then
    raise exception 'A System Administrator cannot submit, approve or reject. Give the person a business role instead.'
      using errcode = 'check_violation';
  end if;
  return new;
end $$;

drop trigger if exists role_permissions_no_sysadmin_approval on public.role_permissions;
create trigger role_permissions_no_sysadmin_approval
  before insert or update on public.role_permissions
  for each row execute function public.role_permissions_no_sysadmin_approval();

-- ---------------------------------------------------------------------------------------------------------------
-- 2. role_assignments
-- ---------------------------------------------------------------------------------------------------------------
create table if not exists public.role_assignments (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies (id),
  user_id       uuid not null references public.profiles (id) on delete cascade,
  role_code     text not null references public.roles (code),
  scope_type    text not null default 'company',
  department_id uuid references public.departments (id),
  project_id    uuid references public.projects (id) on delete cascade,
  valid_from    date not null default ((now() at time zone 'Asia/Phnom_Penh')::date),
  valid_to      date,
  revoked_at    timestamptz,
  revoked_by    uuid references public.profiles (id) on delete set null,
  granted_by    uuid references public.profiles (id) on delete set null,
  reason        text,
  source        text not null default 'manual',
  created_at    timestamptz not null default now(),
  created_by    uuid,
  updated_at    timestamptz not null default now(),
  updated_by    uuid,
  constraint role_assignments_scope_check check (scope_type in ('company', 'department', 'project')),
  constraint role_assignments_scope_target_check check (
    (scope_type = 'company'    and department_id is null     and project_id is null) or
    (scope_type = 'department' and department_id is not null and project_id is null) or
    (scope_type = 'project'    and project_id is not null    and department_id is null)
  ),
  constraint role_assignments_dates_check check (valid_to is null or valid_to >= valid_from),
  constraint role_assignments_source_check check (source in ('manual', 'user_roles', 'backfill'))
);

comment on table public.role_assignments is
  'WP5: who holds which role, at which scope (company, department, project), between which dates. Valid on a day when valid_from <= day <= valid_to (Cambodia time) and not revoked. Ended or revoked, never deleted.';

create index if not exists role_assignments_user_idx on public.role_assignments (user_id, role_code);
create index if not exists role_assignments_project_idx on public.role_assignments (project_id) where project_id is not null;
create index if not exists role_assignments_department_idx on public.role_assignments (department_id) where department_id is not null;

-- Today in Cambodia time. Assignments are dated, not timed.
create or replace function public.dcos_today()
returns date
language sql
stable
set search_path = ''
as $$ select (now() at time zone 'Asia/Phnom_Penh')::date $$;

-- The company for a new assignment: the person's, else the only company, else the granter's, else the first one.
create or replace function public.role_assignment_company(p_user uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select company_id from public.profiles where id = p_user),
    public.default_company_id(),
    (select company_id from public.profiles where id = auth.uid()),
    (select id from public.companies order by created_at, id limit 1))
$$;

create or replace function public.role_assignments_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_dept_company uuid;
begin
  if tg_op = 'INSERT' then
    new.company_id := coalesce(new.company_id, public.role_assignment_company(new.user_id));
    new.granted_by := coalesce(new.granted_by, auth.uid());
  else
    if new.user_id <> old.user_id or new.role_code <> old.role_code or new.scope_type <> old.scope_type
       or new.department_id is distinct from old.department_id or new.project_id is distinct from old.project_id
       or new.company_id <> old.company_id then
      raise exception 'Only the dates and reason of a role assignment can change. End it and add a new one.'
        using errcode = 'check_violation';
    end if;
    if old.revoked_at is not null and new.revoked_at is distinct from old.revoked_at then
      raise exception 'A revoked assignment stays revoked. Add a new one.' using errcode = 'check_violation';
    end if;
    if new.revoked_at is not null and old.revoked_at is null then
      new.revoked_by := coalesce(auth.uid(), new.revoked_by);
    end if;
  end if;

  if new.department_id is not null then
    select company_id into v_dept_company from public.departments where id = new.department_id;
    if v_dept_company is distinct from new.company_id then
      raise exception 'The department is not in the assignment''s company.' using errcode = 'check_violation';
    end if;
  end if;

  -- Only an administrator (or the database itself) grants the platform roles.
  if new.role_code in ('L0', 'SYSADMIN') and auth.uid() is not null and not public.is_admin(auth.uid()) then
    raise exception 'Only a system administrator can grant %.', new.role_code using errcode = 'insufficient_privilege';
  end if;

  -- No two assignments of the same role and scope may overlap in time.
  if exists (
    select 1 from public.role_assignments ra
    where ra.id <> new.id
      and ra.user_id = new.user_id and ra.role_code = new.role_code and ra.scope_type = new.scope_type
      and ra.department_id is not distinct from new.department_id
      and ra.project_id is not distinct from new.project_id
      and ra.revoked_at is null and new.revoked_at is null
      and daterange(ra.valid_from, ra.valid_to, '[]') && daterange(new.valid_from, new.valid_to, '[]')
  ) then
    raise exception 'This person already holds this role at this scope for part of these dates.'
      using errcode = 'unique_violation';
  end if;
  return new;
end $$;

drop trigger if exists role_assignments_before_write on public.role_assignments;
create trigger role_assignments_before_write
  before insert or update on public.role_assignments
  for each row execute function public.role_assignments_before_write();

drop trigger if exists role_assignments_set_audit_fields on public.role_assignments;
create trigger role_assignments_set_audit_fields
  before insert or update on public.role_assignments
  for each row execute function public.set_audit_fields();

create or replace function public.role_assignments_no_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if auth.uid() is null and current_setting('dcos.allow_role_assignment_delete', true) = 'on' then
    return old;
  end if;
  raise exception 'Role assignments are never deleted. Set an end date instead.' using errcode = 'check_violation';
end $$;

drop trigger if exists role_assignments_no_delete on public.role_assignments;
create trigger role_assignments_no_delete
  before delete on public.role_assignments
  for each row execute function public.role_assignments_no_delete();

-- ---------------------------------------------------------------------------------------------------------------
-- 3. Keep user_roles in step (company scope only). Project and department assignments never reach user_roles,
--    so the older functions that still read user_roles treat them as "no role": stricter, never wider.
-- ---------------------------------------------------------------------------------------------------------------

-- A company assignment that is valid today has a user_roles row; when none is valid any more, the row goes.
create or replace function public.role_assignments_sync_user_roles(p_user uuid, p_role text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.role_assignments ra
    where ra.user_id = p_user and ra.role_code = p_role and ra.scope_type = 'company'
      and ra.valid_from <= public.dcos_today() and (ra.valid_to is null or ra.valid_to >= public.dcos_today()) and ra.revoked_at is null
  ) then
    insert into public.user_roles (user_id, role_code) values (p_user, p_role) on conflict do nothing;
  else
    delete from public.user_roles where user_id = p_user and role_code = p_role;
  end if;
end $$;

create or replace function public.role_assignments_after_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if pg_trigger_depth() > 1 then
    return null;
  end if;
  if new.scope_type = 'company' then
    perform public.role_assignments_sync_user_roles(new.user_id, new.role_code);
  elsif new.scope_type = 'project' and new.valid_from <= public.dcos_today()
        and (new.valid_to is null or new.valid_to >= public.dcos_today()) and new.revoked_at is null then
    -- A project role makes the person a project member, so the membership checks let them in.
    insert into public.project_members (project_id, user_id, role_code, added_by)
    values (new.project_id, new.user_id, new.role_code, coalesce(auth.uid(), new.granted_by))
    on conflict (project_id, user_id) do nothing;
  end if;
  return null;
end $$;

drop trigger if exists role_assignments_after_write on public.role_assignments;
create trigger role_assignments_after_write
  after insert or update on public.role_assignments
  for each row execute function public.role_assignments_after_write();

-- The existing user screens still write user_roles: mirror those writes into role_assignments.
create or replace function public.user_roles_to_assignments()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if pg_trigger_depth() > 1 then
    return null;
  end if;
  if tg_op = 'INSERT' then
    if not exists (
      select 1 from public.role_assignments ra
      where ra.user_id = new.user_id and ra.role_code = new.role_code and ra.scope_type = 'company'
        and ra.valid_from <= public.dcos_today() and (ra.valid_to is null or ra.valid_to >= public.dcos_today()) and ra.revoked_at is null
    ) then
      insert into public.role_assignments (company_id, user_id, role_code, scope_type, valid_from, source, reason)
      values (public.role_assignment_company(new.user_id), new.user_id, new.role_code, 'company',
              public.dcos_today(), 'user_roles', 'Granted in the user screen');
    end if;
  elsif tg_op = 'DELETE' then
    update public.role_assignments
    set revoked_at = now(), revoked_by = auth.uid(),
        reason = coalesce(reason || '; ', '') || 'Removed in the user screen'
    where user_id = old.user_id and role_code = old.role_code and scope_type = 'company' and revoked_at is null
      and (valid_to is null or valid_to >= public.dcos_today());
  end if;
  return null;
end $$;

drop trigger if exists user_roles_to_assignments on public.user_roles;
create trigger user_roles_to_assignments
  after insert or delete on public.user_roles
  for each row execute function public.user_roles_to_assignments();

-- Daily: assignments that ended or start today change user_roles.
create or replace function public.role_assignments_daily_sync()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  n integer := 0;
begin
  for r in
    select distinct user_id, role_code from public.role_assignments where scope_type = 'company'
  loop
    perform public.role_assignments_sync_user_roles(r.user_id, r.role_code);
    n := n + 1;
  end loop;
  return n;
end $$;

revoke all on function public.role_assignments_daily_sync() from public, anon, authenticated;
revoke all on function public.role_assignments_sync_user_roles(uuid, text) from public, anon, authenticated;

do $$
begin
  if to_regnamespace('cron') is not null then
    perform cron.unschedule(jobid) from cron.job where jobname = 'dcos-role-assignments-daily';
    perform cron.schedule('dcos-role-assignments-daily', '5 17 * * *', 'select public.role_assignments_daily_sync()');
  end if;
end $$;

-- ---------------------------------------------------------------------------------------------------------------
-- 4. Copy what exists today
-- ---------------------------------------------------------------------------------------------------------------
insert into public.role_assignments (company_id, user_id, role_code, scope_type, valid_from, source, reason, created_at)
select public.role_assignment_company(ur.user_id), ur.user_id, ur.role_code, 'company',
       least(coalesce(ur.created_at, now())::date, public.dcos_today()), 'backfill', 'Copied from user_roles (WP5)', coalesce(ur.created_at, now())
from public.user_roles ur
join public.profiles p on p.id = ur.user_id
where public.role_assignment_company(ur.user_id) is not null
  and not exists (select 1 from public.role_assignments ra
                  where ra.user_id = ur.user_id and ra.role_code = ur.role_code and ra.scope_type = 'company');

-- Today's administrators (profiles.role = 'admin') become System Administrators. This changes nothing for them:
-- is_admin() already passes on profiles.role.
insert into public.role_assignments (company_id, user_id, role_code, scope_type, valid_from, source, reason)
select public.role_assignment_company(p.id), p.id, 'SYSADMIN', 'company', public.dcos_today(), 'backfill',
       'Administrator in profiles.role (WP5)'
from public.profiles p
where p.role = 'admin'
  and public.role_assignment_company(p.id) is not null
  and not exists (select 1 from public.role_assignments ra
                  where ra.user_id = p.id and ra.role_code = 'SYSADMIN' and ra.scope_type = 'company');

-- ---------------------------------------------------------------------------------------------------------------
-- 5. Permission checks
-- ---------------------------------------------------------------------------------------------------------------

-- One permission row field by name.
create or replace function public.role_permission_field(rp public.role_permissions, p_field text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case p_field
    when 'view'       then rp.view
    when 'edit'       then rp.edit
    when 'can_create' then rp.can_create
    when 'delete'     then rp.delete
    when 'submit'     then rp.submit
    when 'approve'    then rp.approve
    when 'reject'     then rp.reject
    when 'export'     then rp.export
    when 'transmit'   then rp.transmit
    when 'configure'  then rp.configure
    when 'reassign'   then rp.reassign
    else false
  end
$$;

create or replace function public.is_admin(uid uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = uid and p.role = 'admin'
  )
  or exists (
    select 1 from public.user_roles ur
    where ur.user_id = uid and ur.role_code = 'admin'
  )
  or exists (
    select 1 from public.role_assignments ra
    where ra.user_id = uid and ra.role_code = 'SYSADMIN' and ra.scope_type = 'company'
      and ra.valid_from <= public.dcos_today() and (ra.valid_to is null or ra.valid_to >= public.dcos_today()) and ra.revoked_at is null
  );
$$;

-- Company-wide check: "may this user do this anywhere in the company?". Used by every existing policy and
-- function. Reads company-scope assignments valid today. Administrators pass everything except Submit,
-- Approve and Reject: administration is not business approval.
create or replace function public.has_permission(p_module text, p_action text, p_field text default 'view')
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    (is_admin(auth.uid()) and p_field not in ('submit', 'approve', 'reject'))
    or exists (
      select 1
      from role_assignments ra
      join role_permissions rp on rp.role_code = ra.role_code
      where ra.user_id = auth.uid()
        and ra.scope_type = 'company'
        and ra.valid_from <= dcos_today()
        and (ra.valid_to is null or ra.valid_to >= dcos_today()) and ra.revoked_at is null
        and rp.module = p_module
        and rp.action = p_action
        and role_permission_field(rp, p_field)
    );
$$;

-- Record check: company permission, or a project assignment for p_project_id, or a department assignment for
-- p_department_id.
create or replace function public.has_scoped_permission(
  p_module text, p_action text, p_field text, p_project_id uuid, p_department_id uuid default null)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select has_permission(p_module, p_action, p_field)
    or ((p_project_id is not null or p_department_id is not null) and exists (
      select 1
      from role_assignments ra
      join role_permissions rp on rp.role_code = ra.role_code
      where ra.user_id = auth.uid()
        and ra.valid_from <= dcos_today()
        and (ra.valid_to is null or ra.valid_to >= dcos_today()) and ra.revoked_at is null
        and ((ra.scope_type = 'project' and ra.project_id = p_project_id)
          or (ra.scope_type = 'department' and ra.department_id = p_department_id))
        and rp.module = p_module
        and rp.action = p_action
        and role_permission_field(rp, p_field)
    ));
$$;

grant execute on function public.has_scoped_permission(text, text, text, uuid, uuid) to authenticated;
grant execute on function public.dcos_today() to authenticated;

-- Role codes for the menus: every role the user holds today, at any scope. Screens only hide and show with it;
-- the database still decides per record.
create or replace function public.my_role_codes()
returns setof text
language sql
stable
security definer
set search_path = ''
as $$
  select distinct ra.role_code
  from public.role_assignments ra
  where ra.user_id = auth.uid()
    and ra.valid_from <= public.dcos_today()
    and (ra.valid_to is null or ra.valid_to >= public.dcos_today()) and ra.revoked_at is null
$$;

grant execute on function public.my_role_codes() to authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- 6. RLS on role_assignments
-- ---------------------------------------------------------------------------------------------------------------
alter table public.role_assignments enable row level security;

drop policy if exists role_assignments_select on public.role_assignments;
create policy role_assignments_select on public.role_assignments
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.has_permission('admin_config', 'assign_roles', 'view')));

drop policy if exists role_assignments_insert on public.role_assignments;
create policy role_assignments_insert on public.role_assignments
  for insert to authenticated
  with check ((select public.has_permission('admin_config', 'assign_roles', 'configure')));

drop policy if exists role_assignments_update on public.role_assignments;
create policy role_assignments_update on public.role_assignments
  for update to authenticated
  using ((select public.has_permission('admin_config', 'assign_roles', 'configure')))
  with check ((select public.has_permission('admin_config', 'assign_roles', 'configure')));

grant select, insert, update on public.role_assignments to authenticated;

select public.audit_enable('public.role_assignments', null, null);

-- ---------------------------------------------------------------------------------------------------------------
-- 7. Project tables: company permission OR permission on this row's project
-- ---------------------------------------------------------------------------------------------------------------
do $$
declare
  r record;
  v_wrapper constant text :=
    '\(\s*SELECT\s+(?:public\.)?has_permission\((''[^'']*''::text),\s*(''[^'']*''::text),\s*(''[^'']*''::text)\)\s+AS\s+has_permission\)';
  v_bare constant text :=
    '\m(?:public\.)?has_permission\((''[^'']*''::text),\s*(''[^'']*''::text),\s*(''[^'']*''::text)\)';
  v_marker constant text := 'wp5_scope_marker(\1, \2, \3)';
  v_marker_re constant text :=
    'wp5_scope_marker\((''[^'']*''::text), (''[^'']*''::text), (''[^'']*''::text)\)';
  v_repl constant text := '((SELECT has_permission(\1, \2, \3)) OR has_scoped_permission(\1, \2, \3, project_id))';
  v_qual text;
  v_check text;
  v_sql text;
  n integer := 0;
begin
  for r in
    select pol.schemaname, pol.tablename, pol.policyname, pol.qual, pol.with_check
    from pg_policies pol
    where pol.schemaname = 'public'
      and (pol.qual ~ 'has_permission\(' or pol.with_check ~ 'has_permission\(')
      and exists (select 1 from information_schema.columns c
                  where c.table_schema = 'public' and c.table_name = pol.tablename and c.column_name = 'project_id')
      -- no other sub-query: "project_id" must mean this table's column
      and regexp_replace(coalesce(pol.qual, '') || ' ' || coalesce(pol.with_check, ''), v_wrapper, '', 'gi') !~* 'select'
      and coalesce(pol.qual, '') !~ 'has_scoped_permission' and coalesce(pol.with_check, '') !~ 'has_scoped_permission'
  loop
    -- two passes through a marker, so the new has_permission call is not matched again
    v_qual  := regexp_replace(regexp_replace(r.qual, v_wrapper, v_marker, 'gi'), v_bare, v_marker, 'g');
    v_check := regexp_replace(regexp_replace(r.with_check, v_wrapper, v_marker, 'gi'), v_bare, v_marker, 'g');
    v_qual  := regexp_replace(v_qual, v_marker_re, v_repl, 'g');
    v_check := regexp_replace(v_check, v_marker_re, v_repl, 'g');
    v_sql := format('alter policy %I on %I.%I', r.policyname, r.schemaname, r.tablename);
    if v_qual is not null then v_sql := v_sql || format(' using (%s)', v_qual); end if;
    if v_check is not null then v_sql := v_sql || format(' with check (%s)', v_check); end if;
    execute v_sql;
    execute format('comment on policy %I on %I.%I is %L', r.policyname, r.schemaname, r.tablename,
                   'WP5: company permission or permission on this row''s project (has_scoped_permission).');
    n := n + 1;
  end loop;
  raise notice 'WP5: % project policies now check project scope', n;
end $$;
