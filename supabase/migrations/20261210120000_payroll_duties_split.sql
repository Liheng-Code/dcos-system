-- Splits payroll duties so that no single role both sets pay and pays it out.
--   HR Manager      : salaries and setup, calculate, HR review, lock
--   Finance Manager : verify, export the bank file, mark paid
--   GM / MD         : approve, lock
-- All of them can view. is_payroll_admin() now means "may view payroll administration".

create or replace function public.payroll_can_manage()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (select 1 from public.my_role_codes() r where r = 'HR_Manager')
      or exists (select 1 from public.departments d where d.department_code = 'HR' and d.department_head = auth.uid());
$$;

create or replace function public.payroll_can_finance()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (select 1 from public.my_role_codes() r where r = 'FM')
      or exists (select 1 from public.departments d where d.department_code = 'FIN' and d.department_head = auth.uid());
$$;

create or replace function public.payroll_can_approve()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (select 1 from public.my_role_codes() r where r in ('L1', 'L2'));
$$;

create or replace function public.is_payroll_admin()
returns boolean
language sql stable security definer set search_path = public
as $$
  select public.payroll_can_manage() or public.payroll_can_finance() or public.payroll_can_approve();
$$;

create or replace function public.payroll_access()
returns jsonb
language sql stable security definer set search_path = public
as $$
  select jsonb_build_object(
    'manage', public.payroll_can_manage(),
    'finance', public.payroll_can_finance(),
    'approve', public.payroll_can_approve());
$$;

revoke all on function public.payroll_can_manage() from public, anon;
revoke all on function public.payroll_can_finance() from public, anon;
revoke all on function public.payroll_can_approve() from public, anon;
revoke all on function public.payroll_access() from public, anon;
grant execute on function public.payroll_can_manage() to authenticated, service_role;
grant execute on function public.payroll_can_finance() to authenticated, service_role;
grant execute on function public.payroll_can_approve() to authenticated, service_role;
grant execute on function public.payroll_access() to authenticated, service_role;

-- ── Salaries and setup: only the HR Manager writes ──────────────────────────

alter policy bank_account_access on public.employee_bank_accounts
  using (employee_id = auth.uid() or public.payroll_can_manage())
  with check (employee_id = auth.uid() or public.payroll_can_manage());
drop policy if exists bank_account_payroll_read on public.employee_bank_accounts;
create policy bank_account_payroll_read on public.employee_bank_accounts
  for select to authenticated using (public.is_payroll_admin());

alter policy enp_hr_write on public.employee_nssf_profiles using (public.payroll_can_manage()) with check (public.payroll_can_manage());
alter policy etp_hr_write on public.employee_tax_profiles using (public.payroll_can_manage()) with check (public.payroll_can_manage());
alter policy epp_hr_write on public.employee_payroll_profiles using (public.payroll_can_manage()) with check (public.payroll_can_manage());
alter policy salary_structure_write on public.employee_salary_structures using (public.payroll_can_manage()) with check (public.payroll_can_manage());
alter policy adjustments_hr_write on public.payroll_adjustments using (public.payroll_can_manage()) with check (public.payroll_can_manage());
alter policy psettings_hr_write on public.payroll_settings using (public.payroll_can_manage()) with check (public.payroll_can_manage());
alter policy seniority_rules_hr_write on public.payroll_seniority_rules using (public.payroll_can_manage()) with check (public.payroll_can_manage());
alter policy nssf_rules_hr_write on public.nssf_rules using (public.payroll_can_manage()) with check (public.payroll_can_manage());
alter policy tos_brackets_hr_write on public.tos_brackets using (public.payroll_can_manage()) with check (public.payroll_can_manage());
alter policy tos_relief_hr_write on public.tos_dependent_relief using (public.payroll_can_manage()) with check (public.payroll_can_manage());
alter policy tos_flat_rates_hr_write on public.tos_flat_rates using (public.payroll_can_manage()) with check (public.payroll_can_manage());
alter policy tos_exchange_rates_hr_write on public.tos_exchange_rates using (public.payroll_can_manage()) with check (public.payroll_can_manage());
alter policy "HR and payroll can manage overtime_payroll" on public.overtime_payroll
  using (public.payroll_can_manage()) with check (public.payroll_can_manage());

-- Cost allocation to projects is accounting work, shared by HR and Finance.
alter policy pca_hr_full on public.payroll_cost_allocations
  using (public.payroll_can_manage() or public.payroll_can_finance())
  with check (public.payroll_can_manage() or public.payroll_can_finance());

-- ── Salary lines are frozen once the run leaves "calculated" ────────────────

alter policy entries_write on public.payroll_entries
  using (public.payroll_can_manage() and exists (select 1 from public.payroll_periods p
          where p.id = payroll_entries.period_id and p.status in ('open', 'draft', 'calculated')))
  with check (public.payroll_can_manage() and exists (select 1 from public.payroll_periods p
          where p.id = payroll_entries.period_id and p.status in ('open', 'draft', 'calculated')));

alter policy entry_lines_write on public.payroll_entry_lines
  using (public.payroll_can_manage() and exists (select 1 from public.payroll_entries e
          join public.payroll_periods p on p.id = e.period_id
          where e.id = payroll_entry_lines.entry_id and p.status in ('open', 'draft', 'calculated')))
  with check (public.payroll_can_manage() and exists (select 1 from public.payroll_entries e
          join public.payroll_periods p on p.id = e.period_id
          where e.id = payroll_entry_lines.entry_id and p.status in ('open', 'draft', 'calculated')));

-- ── Workflow: who may move a payroll run from one status to the next ────────
-- Mirrored for the UI by canTransition() in apps/web/lib/hr/payroll-access.ts.

drop policy if exists periods_hr_full on public.payroll_periods;
drop policy if exists periods_manage_insert on public.payroll_periods;
drop policy if exists periods_manage_delete on public.payroll_periods;
drop policy if exists periods_payroll_update on public.payroll_periods;
create policy periods_manage_insert on public.payroll_periods
  for insert to authenticated with check (public.payroll_can_manage());
create policy periods_manage_delete on public.payroll_periods
  for delete to authenticated using (public.payroll_can_manage());
create policy periods_payroll_update on public.payroll_periods
  for update to authenticated using (public.is_payroll_admin()) with check (public.is_payroll_admin());

create or replace function public.payroll_period_guard()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_manage boolean;
  v_finance boolean;
  v_approve boolean;
  v_allowed boolean;
  -- the columns a reviewer's step is allowed to touch
  v_workflow text[] := array['status', 'rejection_comment', 'reviewed_by', 'reviewed_at', 'verified_by',
    'verified_at', 'director_approved_by', 'director_approved_at', 'locked_by', 'locked_at', 'exported_at', 'updated_at'];
begin
  -- migrations, seeds and server jobs have no signed-in user
  if auth.uid() is null then return new; end if;

  if tg_op = 'INSERT' then
    if new.status not in ('open', 'draft') then
      raise exception 'A new payroll period must start as open' using errcode = '42501';
    end if;
    return new;
  end if;

  v_manage := public.payroll_can_manage();
  v_finance := public.payroll_can_finance();
  v_approve := public.payroll_can_approve();

  if not v_manage and (to_jsonb(new) - v_workflow) is distinct from (to_jsonb(old) - v_workflow) then
    raise exception 'Only the HR Manager can edit a payroll period' using errcode = '42501';
  end if;

  if new.status is not distinct from old.status then
    if not v_manage then
      raise exception 'Only the HR Manager can edit a payroll period' using errcode = '42501';
    end if;
    return new;
  end if;

  v_allowed := case old.status || '>' || new.status
    when 'open>calculated' then v_manage
    when 'draft>calculated' then v_manage
    when 'calculated>hr_reviewed' then v_manage
    when 'hr_reviewed>finance_verified' then v_finance
    when 'finance_verified>director_approved' then v_approve
    when 'director_approved>locked' then v_manage or v_approve
    when 'locked>exported' then v_finance
    when 'exported>paid' then v_finance
    when 'paid>closed' then v_manage or v_finance
    -- sending a run back for correction
    when 'hr_reviewed>calculated' then v_manage or v_finance
    when 'finance_verified>calculated' then v_approve
    when 'director_approved>calculated' then v_manage or v_approve
    else false
  end;

  if not v_allowed then
    raise exception 'You cannot move this payroll from "%" to "%"',
      replace(old.status, '_', ' '), replace(new.status, '_', ' ') using errcode = '42501';
  end if;
  return new;
end $$;

drop trigger if exists trg_payroll_period_guard on public.payroll_periods;
create trigger trg_payroll_period_guard
  before insert or update on public.payroll_periods
  for each row execute function public.payroll_period_guard();

-- Payslips are published when the run is paid, whoever marks it.
create or replace function public.payroll_publish_payslips()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.status = 'paid' and old.status is distinct from new.status then
    update public.payroll_entries set status = 'paid' where period_id = new.id;
  end if;
  return new;
end $$;

drop trigger if exists trg_payroll_publish_payslips on public.payroll_periods;
create trigger trg_payroll_publish_payslips
  after update of status on public.payroll_periods
  for each row execute function public.payroll_publish_payslips();
