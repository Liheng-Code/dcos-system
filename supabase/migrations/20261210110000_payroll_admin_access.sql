-- Payroll administration belongs to the Managing Director (L1), the General Manager (L2) and the
-- HR Manager (the HR_Manager role, or whoever heads HR & Administration). Everyone else sees only
-- their own payroll records. The wider is_hr_admin() still governs the rest of HR.

create or replace function public.is_payroll_admin()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (select 1 from public.my_role_codes() r where r in ('L1', 'L2', 'HR_Manager'))
      or exists (select 1 from public.departments d where d.department_code = 'HR' and d.department_head = auth.uid());
$$;

revoke all on function public.is_payroll_admin() from public, anon;
grant execute on function public.is_payroll_admin() to authenticated, service_role;

alter policy bank_account_access on public.employee_bank_accounts
  using (employee_id = auth.uid() or public.is_payroll_admin()) with check (employee_id = auth.uid() or public.is_payroll_admin());

alter policy enp_own_read on public.employee_nssf_profiles using (employee_id = auth.uid() or public.is_payroll_admin());
alter policy enp_hr_write on public.employee_nssf_profiles using (public.is_payroll_admin()) with check (public.is_payroll_admin());
alter policy etp_own_read on public.employee_tax_profiles using (employee_id = auth.uid() or public.is_payroll_admin());
alter policy etp_hr_write on public.employee_tax_profiles using (public.is_payroll_admin()) with check (public.is_payroll_admin());
alter policy salary_structure_read on public.employee_salary_structures using (employee_id = auth.uid() or public.is_payroll_admin());
alter policy salary_structure_write on public.employee_salary_structures using (public.is_payroll_admin()) with check (public.is_payroll_admin());
alter policy epp_own_read on public.employee_payroll_profiles using (employee_id = auth.uid() or public.is_payroll_admin());
alter policy epp_hr_write on public.employee_payroll_profiles using (public.is_payroll_admin()) with check (public.is_payroll_admin());

alter policy adjustments_own_read on public.payroll_adjustments using (employee_id = auth.uid() or public.is_payroll_admin());
alter policy adjustments_hr_write on public.payroll_adjustments using (public.is_payroll_admin()) with check (public.is_payroll_admin());
alter policy entries_read on public.payroll_entries using (employee_id = auth.uid() or public.is_payroll_admin());
alter policy entries_write on public.payroll_entries using (public.is_payroll_admin()) with check (public.is_payroll_admin());
alter policy entry_lines_read on public.payroll_entry_lines
  using (exists (select 1 from public.payroll_entries pe
                  where pe.id = payroll_entry_lines.entry_id and (pe.employee_id = auth.uid() or public.is_payroll_admin())));
alter policy entry_lines_write on public.payroll_entry_lines using (public.is_payroll_admin()) with check (public.is_payroll_admin());

alter policy audit_log_hr_read on public.payroll_audit_log using (public.is_payroll_admin() or auth.uid() = user_id);
alter policy pnotif_own_read on public.payroll_notifications using (recipient_id = auth.uid() or public.is_payroll_admin());
alter policy pnotif_hr_write on public.payroll_notifications with check (public.is_payroll_admin());
alter policy periods_hr_full on public.payroll_periods using (public.is_payroll_admin()) with check (public.is_payroll_admin());
alter policy psettings_hr_write on public.payroll_settings using (public.is_payroll_admin()) with check (public.is_payroll_admin());
alter policy seniority_rules_hr_write on public.payroll_seniority_rules using (public.is_payroll_admin()) with check (public.is_payroll_admin());
alter policy nssf_rules_hr_write on public.nssf_rules using (public.is_payroll_admin()) with check (public.is_payroll_admin());
alter policy pca_hr_full on public.payroll_cost_allocations using (public.is_payroll_admin()) with check (public.is_payroll_admin());
alter policy pca_finance_read on public.payroll_cost_allocations using (public.is_payroll_admin() or auth.uid() = confirmed_by);

-- Overtime pay (rate and amount) was readable by every signed-in user.
alter policy "Authenticated users can view overtime_payroll" on public.overtime_payroll
  using (employee_id = auth.uid() or public.is_payroll_admin());
alter policy "HR and payroll can manage overtime_payroll" on public.overtime_payroll
  using (public.is_payroll_admin()) with check (public.is_payroll_admin());
