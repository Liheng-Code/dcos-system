-- Attendance setup and supervisor entry belong to HR administrators: is_hr_admin(), the same
-- rule the menu uses (admin account, HR_Manager or admin role, or system administrator).
-- Before this, shifts and sites checked only the account role and attendance only the assigned
-- roles, so someone could see a page and still be refused when saving.

-- ── Shifts and sites ────────────────────────────────────────────────────────
drop policy if exists "work_shifts_write" on public.work_shifts;
create policy "work_shifts_write" on public.work_shifts
  for all to authenticated
  using ((select public.is_hr_admin())) with check ((select public.is_hr_admin()));

drop policy if exists "shift_assignments_write" on public.employee_shift_assignments;
create policy "shift_assignments_write" on public.employee_shift_assignments
  for all to authenticated
  using ((select public.is_hr_admin())) with check ((select public.is_hr_admin()));

drop policy if exists "site_locations_hr_read" on public.site_locations;
create policy "site_locations_hr_read" on public.site_locations
  for select to authenticated using ((select public.is_hr_admin()));

drop policy if exists "site_locations_write" on public.site_locations;
create policy "site_locations_write" on public.site_locations
  for all to authenticated
  using ((select public.is_hr_admin())) with check ((select public.is_hr_admin()));

drop policy if exists "attendance_site_assignments_hr_read" on public.employee_attendance_site_assignments;
create policy "attendance_site_assignments_hr_read" on public.employee_attendance_site_assignments
  for select to authenticated using ((select public.is_hr_admin()));

drop policy if exists "attendance_site_assignments_hr_write" on public.employee_attendance_site_assignments;
create policy "attendance_site_assignments_hr_write" on public.employee_attendance_site_assignments
  for all to authenticated
  using ((select public.is_hr_admin())) with check ((select public.is_hr_admin()));

-- ── Attendance records: supervisor entry, and reading for reports ───────────
drop policy if exists "HR Manager can create for others" on public.attendance_records;
create policy "HR Manager can create for others" on public.attendance_records
  for insert to authenticated with check ((select public.is_hr_admin()));

drop policy if exists "HR Manager can update attendance" on public.attendance_records;
create policy "HR Manager can update attendance" on public.attendance_records
  for update to authenticated
  using ((select public.is_hr_admin())) with check ((select public.is_hr_admin()));

-- HR officers (role HR) read everyone's attendance for reports but change nothing.
drop policy if exists "HR and managers can view all attendance" on public.attendance_records;
create policy "HR and managers can view all attendance" on public.attendance_records
  for select to authenticated
  using (
    (select public.is_hr_admin())
    or exists (select 1 from public.user_roles ur where ur.user_id = (select auth.uid()) and ur.role_code = 'HR')
  );

-- Supervisor entry also writes a check-in log for each person; that insert was refused.
drop policy if exists "HR admin can create logs for others" on public.attendance_logs;
create policy "HR admin can create logs for others" on public.attendance_logs
  for insert to authenticated with check ((select public.is_hr_admin()));
