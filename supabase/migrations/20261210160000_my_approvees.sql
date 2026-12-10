-- An approver can see whose leave and overtime comes to them, and nobody but HR can read
-- other people's approval chains.
--
--   hr_approval_chain_calc  the rule itself (the former hr_approval_chain); not callable by clients
--   hr_approval_chain       one person's chain: your own, or anyone's for HR
--   hr_approval_chains      everyone's chain: HR only (no rows otherwise)
--   hr_my_approvees         the people whose requests come to the signed-in user

do $$
begin
  if to_regprocedure('public.hr_approval_chain_calc(uuid)') is null then
    alter function public.hr_approval_chain(uuid) rename to hr_approval_chain_calc;
  end if;
end $$;

revoke all on function public.hr_approval_chain_calc(uuid) from public, anon, authenticated, service_role;

-- pg_trigger_depth: creating a leave request works out the employee's chain, whoever creates it.
create or replace function public.hr_approval_chain(p_employee uuid)
returns table (first_approver uuid, final_approver uuid, no_approval boolean, is_manual boolean)
language sql stable security definer set search_path = public
as $$
  select c.first_approver, c.final_approver, c.no_approval, c.is_manual
    from public.hr_approval_chain_calc(p_employee) c
   where coalesce(auth.role(), '') <> 'authenticated'
      or p_employee = auth.uid()
      or public.is_hr_admin()
      or pg_trigger_depth() > 0;
$$;

create or replace function public.hr_approval_chains()
returns table (employee_id uuid, first_approver uuid, final_approver uuid, no_approval boolean, is_manual boolean)
language sql stable security definer set search_path = public
as $$
  select p.id, c.first_approver, c.final_approver, c.no_approval, c.is_manual
    from profiles p cross join lateral public.hr_approval_chain_calc(p.id) c
   where coalesce(auth.role(), '') <> 'authenticated' or public.is_hr_admin();
$$;

-- System and test logins (no staff ID, no line manager) are not listed.
create or replace function public.hr_my_approvees()
returns table (employee_id uuid, full_name text, position_name text, department_name text, step text)
language sql stable security definer set search_path = public
as $$
  select p.id,
         p.full_name::text,
         coalesce(pos.position_name, p.job_title)::text,
         d.department_name::text,
         case when c.first_approver = auth.uid() then 'first' else 'final' end
    from profiles p
    cross join lateral public.hr_approval_chain_calc(p.id) c
    left join positions pos on pos.id = p.position_id
    left join departments d on d.id = p.department_id
   where p.status::text = 'active'
     and (nullif(p.employee_id, '') is not null or nullif(p.report_to, '') is not null)
     and auth.uid() in (c.first_approver, c.final_approver)
   order by 5 desc, 2;
$$;

revoke all on function public.hr_approval_chain(uuid) from public, anon;
revoke all on function public.hr_approval_chains() from public, anon;
revoke all on function public.hr_my_approvees() from public, anon;
grant execute on function public.hr_approval_chain(uuid) to authenticated, service_role;
grant execute on function public.hr_approval_chains() to authenticated, service_role;
grant execute on function public.hr_my_approvees() to authenticated, service_role;
