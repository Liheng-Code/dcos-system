-- An employee changes only their own personal details. Their job record (line manager, level,
-- join date, status, identity documents and the rest) is changed by HR.
--
-- Also: nothing decides who is HR from profiles.level any more. It is a job label, and these
-- rules now use assigned roles.

-- An allow-list, so a column added later is protected until it is deliberately listed here.
create or replace function public.fn_guard_profiles_protected_columns()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_own text[] := array[
    'phone', 'address', 'current_address', 'permanent_address', 'gender',
    'emergency_contact_name', 'emergency_contact_relationship', 'emergency_contact_phone', 'emergency_contact_address',
    'shirt_size', 'pant_size', 'safety_shoe_size', 'helmet_size', 'vest_size',
    'avatar_url', 'notification_preferences',
    -- set by sign-in, Telegram linking (which has its own guard) and timestamps
    'telegram_user_id', 'first_login_at', 'last_login_at', 'password_changed_at', 'updated_at'
  ];
  v_changed text;
begin
  -- service_role and direct database work (seeds, cron, migrations) have no end user.
  if auth.role() = 'service_role' or auth.uid() is null then
    return new;
  end if;

  if public.is_admin(auth.uid()) or public.is_hr(auth.uid()) then
    return new;
  end if;

  -- The app fills in a missing company the first time it needs one.
  if old.company_id is null then
    v_own := array_append(v_own, 'company_id');
  end if;

  select string_agg(n.key, ', ' order by n.key) into v_changed
    from jsonb_each(to_jsonb(new) - v_own) n
   where n.value is distinct from (to_jsonb(old) -> n.key);

  if v_changed is not null then
    raise exception 'Only HR can change: %', v_changed using errcode = '42501';
  end if;

  return new;
end;
$$;

revoke execute on function public.fn_guard_profiles_protected_columns() from public, anon, authenticated;

-- ── Rules that trusted profiles.level ───────────────────────────────────────
drop policy if exists "leave_seniority_rules_manage" on public.leave_seniority_rules;
create policy "leave_seniority_rules_manage" on public.leave_seniority_rules
  for all to authenticated
  using ((select public.is_hr_admin())) with check ((select public.is_hr_admin()));

drop policy if exists "HR admin can manage overtime_rates" on public.overtime_rates;
create policy "HR admin can manage overtime_rates" on public.overtime_rates
  for all to authenticated
  using ((select public.is_hr_admin())) with check ((select public.is_hr_admin()));

drop policy if exists "HR admin can manage overtime_limits" on public.overtime_limits;
create policy "HR admin can manage overtime_limits" on public.overtime_limits
  for all to authenticated
  using ((select public.is_hr_admin())) with check ((select public.is_hr_admin()));

drop policy if exists "HR admin can manage overtime_level_config" on public.overtime_level_config;
create policy "HR admin can manage overtime_level_config" on public.overtime_level_config
  for all to authenticated
  using ((select public.is_hr_admin())) with check ((select public.is_hr_admin()));

drop policy if exists "Employees can create their own OT requests" on public.overtime_requests;
create policy "Employees can create their own OT requests" on public.overtime_requests
  for insert to authenticated
  with check (
    employee_id = (select auth.uid())
    or (select public.is_hr_admin())
    or exists (select 1 from public.user_roles ur where ur.user_id = (select auth.uid()) and ur.role_code = 'HR')
  );

drop policy if exists "HR can update any OT request" on public.overtime_requests;
create policy "HR can update any OT request" on public.overtime_requests
  for update to authenticated
  using (
    (select public.is_hr_admin())
    or exists (select 1 from public.user_roles ur where ur.user_id = (select auth.uid()) and ur.role_code = 'HR')
  );
