-- Who holds a payroll duty, so a run can be announced to whoever has the next step.
-- Same definition as payroll_can_manage / payroll_can_finance / payroll_can_approve.

create or replace function public.payroll_duty_holders(p_duties text[])
returns setof uuid
language sql stable security definer set search_path = public
as $$
  select ra.user_id
    from public.role_assignments ra
   where ra.revoked_at is null
     and ra.valid_from <= public.dcos_today()
     and (ra.valid_to is null or ra.valid_to >= public.dcos_today())
     and (('manage' = any (p_duties) and ra.role_code = 'HR_Manager')
       or ('finance' = any (p_duties) and ra.role_code = 'FM')
       or ('approve' = any (p_duties) and ra.role_code in ('L1', 'L2')))
  union
  select d.department_head
    from public.departments d
   where d.department_head is not null
     and (('manage' = any (p_duties) and d.department_code = 'HR')
       or ('finance' = any (p_duties) and d.department_code = 'FIN'));
$$;

revoke all on function public.payroll_duty_holders(text[]) from public, anon, authenticated;
grant execute on function public.payroll_duty_holders(text[]) to service_role;
