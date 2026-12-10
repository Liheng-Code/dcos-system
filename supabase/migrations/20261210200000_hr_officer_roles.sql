-- HR roles for the organization and the employee records.
--
--   HR Manager / system administrator (is_hr): everything.
--   HR officer (role HR): adds and edits employees, except what below is the manager's, and
--     their own job record, which somebody else changes.
--   Only the manager: line manager, status, level and system access; departments, positions,
--     teams and reporting lines; assignment rules (officers read them).

create or replace function public.is_hr_officer()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.user_roles ur where ur.user_id = auth.uid() and ur.role_code = 'HR');
$$;

revoke all on function public.is_hr_officer() from public, anon;
grant execute on function public.is_hr_officer() to authenticated, service_role;

-- ── Employee records (profiles) ─────────────────────────────────────────────
drop policy if exists "profiles_update_self_or_admin" on public.profiles;
create policy "profiles_update_self_or_admin" on public.profiles
  for update to authenticated
  using (id = (select auth.uid()) or (select public.is_admin()) or (select public.is_hr()) or (select public.is_hr_officer()))
  with check (id = (select auth.uid()) or (select public.is_admin()) or (select public.is_hr()) or (select public.is_hr_officer()));

create or replace function public.fn_guard_profiles_protected_columns()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- what a person may change on their own record
  v_own text[] := array[
    'phone', 'address', 'current_address', 'permanent_address', 'gender',
    'emergency_contact_name', 'emergency_contact_relationship', 'emergency_contact_phone', 'emergency_contact_address',
    'shirt_size', 'pant_size', 'safety_shoe_size', 'helmet_size', 'vest_size',
    'avatar_url', 'notification_preferences',
    -- set by sign-in, Telegram linking (which has its own guard) and timestamps
    'telegram_user_id', 'first_login_at', 'last_login_at', 'password_changed_at', 'updated_at'
  ];
  -- what an HR officer may not change on somebody else's record
  v_manager_only text[] := array[
    'report_to', 'status', 'level', 'role', 'account_status', 'email', 'user_code', 'suspended_reason'
  ];
  v_officer boolean;
  v_changed text;
begin
  -- service_role and direct database work (seeds, cron, migrations) have no end user.
  if auth.role() = 'service_role' or auth.uid() is null then
    return new;
  end if;

  if public.is_admin(auth.uid()) or public.is_hr(auth.uid()) then
    return new;
  end if;

  v_officer := public.is_hr_officer() and old.id <> auth.uid();

  -- The app fills in a missing company the first time it needs one.
  if old.company_id is null then
    v_own := array_append(v_own, 'company_id');
  end if;

  -- An empty value and no value are the same thing: forms send null for a blank field.
  select string_agg(n.key, ', ' order by n.key) into v_changed
    from jsonb_each_text(to_jsonb(new)) n
   where nullif(n.value, '') is distinct from nullif(to_jsonb(old) ->> n.key, '')
     and case when v_officer then n.key = any (v_manager_only) else n.key <> all (v_own) end;

  if v_changed is not null then
    raise exception '% can change: %', case when v_officer then 'Only the HR Manager' else 'Only HR' end, v_changed
      using errcode = '42501';
  end if;

  return new;
end;
$$;

revoke execute on function public.fn_guard_profiles_protected_columns() from public, anon, authenticated;

-- ── Employee register ───────────────────────────────────────────────────────
drop policy if exists "employees_insert" on public.employees;
create policy "employees_insert" on public.employees
  for insert to authenticated with check ((select public.is_hr()) or (select public.is_hr_officer()));

drop policy if exists "employees_update" on public.employees;
create policy "employees_update" on public.employees
  for update to authenticated
  using ((select public.is_hr()) or (select public.is_hr_officer()))
  with check ((select public.is_hr()) or (select public.is_hr_officer()));

create or replace function public.employees_guard_manager_fields()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- pg_trigger_depth: the register follows profile changes, which are guarded there.
  if auth.role() is distinct from 'authenticated' or pg_trigger_depth() > 1 or public.is_hr() then
    return new;
  end if;
  if new.status is distinct from old.status or new.manager_employee_id is distinct from old.manager_employee_id then
    raise exception 'Only the HR Manager can change status or line manager' using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke execute on function public.employees_guard_manager_fields() from public, anon, authenticated;

drop trigger if exists employees_guard_manager_fields on public.employees;
create trigger employees_guard_manager_fields before update on public.employees
  for each row execute function public.employees_guard_manager_fields();

drop policy if exists "employee_private_select" on public.employee_private;
create policy "employee_private_select" on public.employee_private
  for select to authenticated using (
    (select public.is_hr()) or (select public.is_hr_officer())
    or exists (select 1 from public.employees e where e.id = employee_private.employee_id and e.profile_id = (select auth.uid()))
  );

drop policy if exists "employee_private_insert" on public.employee_private;
create policy "employee_private_insert" on public.employee_private
  for insert to authenticated with check ((select public.is_hr()) or (select public.is_hr_officer()));

drop policy if exists "employee_private_update" on public.employee_private;
create policy "employee_private_update" on public.employee_private
  for update to authenticated
  using ((select public.is_hr()) or (select public.is_hr_officer()))
  with check ((select public.is_hr()) or (select public.is_hr_officer()));

-- ── Organization ────────────────────────────────────────────────────────────
-- Same rule as the screens (before: assigned role only, which left out system administrators).
do $$
declare t text;
begin
  foreach t in array array['departments', 'positions', 'teams'] loop
    execute format('drop policy if exists "HR Manager can create %1$s" on public.%1$I', t);
    execute format('drop policy if exists "HR Manager can update %1$s" on public.%1$I', t);
    execute format('drop policy if exists "HR Manager can delete %1$s" on public.%1$I', t);
    execute format('create policy "HR Manager can create %1$s" on public.%1$I for insert to authenticated with check ((select public.is_hr_admin()))', t);
    execute format('create policy "HR Manager can update %1$s" on public.%1$I for update to authenticated using ((select public.is_hr_admin())) with check ((select public.is_hr_admin()))', t);
    execute format('create policy "HR Manager can delete %1$s" on public.%1$I for delete to authenticated using ((select public.is_hr_admin()))', t);
  end loop;
end $$;

drop policy if exists "HR Manager can manage reporting structure" on public.reporting_structure;
create policy "HR Manager can manage reporting structure" on public.reporting_structure
  for all to authenticated
  using ((select public.is_hr_admin())) with check ((select public.is_hr_admin()));

drop policy if exists "hr_assignment_rules_read" on public.hr_assignment_rules;
create policy "hr_assignment_rules_read" on public.hr_assignment_rules
  for select to authenticated using ((select public.is_hr()) or (select public.is_hr_officer()));
