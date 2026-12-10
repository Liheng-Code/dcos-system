-- The personal fields of one profile, for the person themselves and HR; nothing for anyone else.
-- Added before the columns are closed (20261210210000), so the app can be released in between.

create or replace function public.profile_private(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
      'date_of_birth', p.date_of_birth,
      'address', p.address,
      'current_address', p.current_address,
      'permanent_address', p.permanent_address,
      'emergency_contact_name', p.emergency_contact_name,
      'emergency_contact_relationship', p.emergency_contact_relationship,
      'emergency_contact_phone', p.emergency_contact_phone,
      'emergency_contact_address', p.emergency_contact_address,
      'national_id_number', p.national_id_number,
      'national_id_expiry', p.national_id_expiry,
      'passport_number', p.passport_number,
      'passport_expiry', p.passport_expiry,
      'visa_number', p.visa_number,
      'visa_expiry', p.visa_expiry,
      'work_permit_number', p.work_permit_number,
      'work_permit_expiry', p.work_permit_expiry,
      'tax_identification_number', p.tax_identification_number,
      'employment_contract_number', p.employment_contract_number
    )
    from public.profiles p
   where p.id = p_id
     and (p_id = auth.uid() or public.is_admin(auth.uid()) or public.is_hr() or public.is_hr_officer());
$$;

revoke all on function public.profile_private(uuid) from public, anon;
grant execute on function public.profile_private(uuid) to authenticated, service_role;
