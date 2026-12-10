-- Leave and overtime approvals follow the organization chart.
--
--   1st: the line manager (profiles.report_to), skipping up past a manager who is not active.
--   2nd: the head of HR & Administration (departments.department_code = 'HR').
--   The person at the top of the chart (no manager, somebody reports to them) needs no approval.
--   An active manual assignment in leave_approver_config still overrides the chart.
--
-- The database now chooses the approvers when a request is created, and a signed-in user can no
-- longer update leave_requests directly: decisions go through the server.

create or replace function public.hr_approval_chain(p_employee uuid)
returns table (first_approver uuid, final_approver uuid, no_approval boolean, is_manual boolean)
language plpgsql stable security definer set search_path = public
as $$
declare
  v_a1 uuid;
  v_a2 uuid;
  v_report_to text;
  v_next text;
  v_manager uuid;
  v_hr uuid;
  v_seen uuid[] := array[p_employee];
begin
  first_approver := null;
  final_approver := null;
  no_approval := false;
  is_manual := false;

  select (array_agg(c.approver_id) filter (where c.approver_level = 1))[1],
         (array_agg(c.approver_id) filter (where c.approver_level = 2))[1]
    into v_a1, v_a2
    from leave_approver_config c
   where c.config_type = 'personal' and c.employee_id = p_employee and c.is_active;

  if v_a1 is not null or v_a2 is not null then
    is_manual := true;
    first_approver := coalesce(v_a1, v_a2);
    final_approver := nullif(v_a2, first_approver);
    return next;
    return;
  end if;

  select nullif(p.report_to, '') into v_report_to from profiles p where p.id = p_employee;

  if v_report_to is null and exists (select 1 from profiles p where p.report_to = p_employee::text) then
    no_approval := true;
    return next;
    return;
  end if;

  v_next := v_report_to;
  while v_next ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' loop
    exit when v_next::uuid = any (v_seen);
    v_seen := v_seen || v_next::uuid;
    v_manager := null;
    select case when p.status::text = 'active' then p.id end, p.report_to
      into v_manager, v_next
      from profiles p where p.id = v_next::uuid;
    exit when v_manager is not null;
  end loop;

  select d.department_head into v_hr
    from departments d
    join profiles p on p.id = d.department_head and p.status::text = 'active'
   where d.department_code = 'HR'
   limit 1;
  v_hr := nullif(v_hr, p_employee);

  -- With no line manager, HR is the only step and takes the first slot.
  first_approver := coalesce(v_manager, v_hr);
  final_approver := nullif(v_hr, first_approver);
  return next;
end;
$$;

create or replace function public.hr_approval_chains()
returns table (employee_id uuid, first_approver uuid, final_approver uuid, no_approval boolean, is_manual boolean)
language sql stable security definer set search_path = public
as $$
  select p.id, c.first_approver, c.final_approver, c.no_approval, c.is_manual
    from profiles p cross join lateral public.hr_approval_chain(p.id) c;
$$;

revoke all on function public.hr_approval_chain(uuid) from public, anon;
revoke all on function public.hr_approval_chains() from public, anon;
grant execute on function public.hr_approval_chain(uuid) to authenticated, service_role;
grant execute on function public.hr_approval_chains() to authenticated, service_role;

create or replace function public.leave_requests_apply_chain()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_chain record;
  v_client boolean := coalesce(auth.role(), '') = 'authenticated';
begin
  -- A signed-in user can only create a draft or a submission, never a decided request.
  if v_client then
    if new.status is distinct from 'draft' then new.status := 'submitted'; end if;
    new.approver_1_id := null;  new.approver_1_status := null; new.approver_1_date := null; new.approver_1_notes := null;
    new.approver_2_id := null;  new.approver_2_status := null; new.approver_2_date := null; new.approver_2_notes := null;
    new.cancellation_approved_by := null;
    new.payroll_reversal_needed := false;
  end if;

  if new.status is distinct from 'submitted' then
    return new;
  end if;

  select * into v_chain from public.hr_approval_chain(new.employee_id);

  new.approver_1_id := v_chain.first_approver;
  new.approver_1_status := case when v_chain.first_approver is not null then 'pending' end;
  new.approver_2_id := v_chain.final_approver;
  new.approver_2_status := case when v_chain.final_approver is not null then 'pending' end;

  if v_chain.no_approval then
    new.status := 'approved';
    perform set_config('dcos.leave_auto_approved', new.id::text, true);
  elsif new.approver_1_id is null then
    raise exception 'No approver is set up for this employee. Ask HR to set a line manager.';
  end if;

  return new;
end;
$$;

-- A request that needs no approval has nobody to post it, so the balance and attendance are posted here.
create or replace function public.leave_requests_post_auto_approval()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if current_setting('dcos.leave_auto_approved', true) is distinct from new.id::text then
    return new;
  end if;

  update leave_balances b set
    carried_over_days = greatest(b.carried_over_days - new.days_requested, 0),
    allocated_days = greatest(b.allocated_days - greatest(new.days_requested - b.carried_over_days, 0), 0),
    used_days = b.used_days + new.days_requested,
    remaining_days = greatest(b.remaining_days - new.days_requested, 0),
    last_updated = now()
  where b.employee_id = new.employee_id
    and b.leave_type_id = new.leave_type_id
    and b.fiscal_year = extract(year from now())::int;

  insert into attendance_records (employee_id, attendance_date, attendance_type, verified)
  select new.employee_id, d::date, 'LEAVE', true
    from generate_series(new.start_date::timestamp, new.end_date::timestamp, interval '1 day') d
  on conflict (employee_id, attendance_date) do update set attendance_type = 'LEAVE', verified = true;

  return new;
end;
$$;

drop trigger if exists leave_requests_apply_chain on public.leave_requests;
create trigger leave_requests_apply_chain before insert on public.leave_requests
  for each row execute function public.leave_requests_apply_chain();

drop trigger if exists leave_requests_post_auto_approval on public.leave_requests;
create trigger leave_requests_post_auto_approval after insert on public.leave_requests
  for each row execute function public.leave_requests_post_auto_approval();

-- These let an employee or approver rewrite any column of a request, including its status.
drop policy if exists "Users can update own draft requests" on public.leave_requests;
drop policy if exists "Employees can withdraw or cancel own requests" on public.leave_requests;
drop policy if exists "Approvers can update requests" on public.leave_requests;
