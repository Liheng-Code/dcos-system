-- WP4 Employee register (Construction-DCOS v1.0, plan section 3, ADR-001 D4).
--
-- Additive only.
--   * public.employees: the person, separate from the login. Employee number EMP-NNNN from the WP2 numbering
--     service, unique in the company, never changed, never reused. profile_id links a login when there is one.
--   * public.employee_private: personal details, readable only by HR (and the person themself).
--   * Back-fill: one employee for every profile that has an employee ID today. The old ID is kept as
--     legacy_employee_no and its running number becomes EMP-NNNN (EMP-2014-0001 -> EMP-0001).
--   * While the HR screens still edit profiles, a trigger copies HR fields from a profile to its employee.
--   * Employees are never deleted: set status 'left' with an end date.

-- ---------------------------------------------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------------------------------------------
create table if not exists public.employees (
  id                   uuid primary key default gen_random_uuid(),
  company_id           uuid not null references public.companies (id) on delete restrict,
  employee_no          text not null,
  legacy_employee_no   text,
  full_name            text not null,
  english_name         text,
  khmer_name           text,
  department_id        uuid references public.departments (id) on delete restrict,
  position_id          uuid references public.positions (id) on delete restrict,
  manager_employee_id  uuid references public.employees (id) on delete restrict,
  employment_type      text not null default 'permanent',
  join_date            date,
  end_date             date,
  status               text not null default 'active',
  work_email           text,
  profile_id           uuid references public.profiles (id) on delete set null,
  created_at           timestamptz not null default now(),
  created_by           uuid,
  updated_at           timestamptz not null default now(),
  updated_by           uuid,
  constraint employees_no_key unique (company_id, employee_no),
  constraint employees_profile_key unique (profile_id),
  constraint employees_no_format_check check (employee_no ~ '^[A-Z][A-Z0-9]*(-[A-Z0-9]+)+$'),
  constraint employees_status_check check (status in ('active', 'on_leave', 'left')),
  constraint employees_employment_type_check check (employment_type ~ '^[a-z_]{2,30}$'),
  constraint employees_left_needs_end_check check (status <> 'left' or end_date is not null),
  constraint employees_dates_check check (end_date is null or join_date is null or end_date >= join_date),
  constraint employees_not_own_manager_check check (manager_employee_id is distinct from id)
);

comment on table public.employees is
  'WP4 employee register: the person, separate from the login (profile_id, optional). Never deleted: status left.';
comment on column public.employees.employee_no is 'EMP-NNNN from numbering_next(company, ''employee''). Never changed or reused.';
comment on column public.employees.legacy_employee_no is 'The employee ID used before WP4 (profiles.employee_id), kept for reference.';
comment on column public.employees.profile_id is 'The login of this person, if they have one.';

create index if not exists employees_company_idx on public.employees (company_id, employee_no);
create index if not exists employees_department_idx on public.employees (department_id);
create index if not exists employees_position_idx on public.employees (position_id);
create index if not exists employees_manager_idx on public.employees (manager_employee_id);

create table if not exists public.employee_private (
  employee_id                    uuid primary key references public.employees (id) on delete restrict,
  gender                         text,
  date_of_birth                  date,
  nationality                    text,
  phone                          text,
  personal_email                 text,
  current_address                text,
  permanent_address              text,
  national_id_number             text,
  national_id_expiry             date,
  passport_number                text,
  passport_expiry                date,
  tax_identification_number      text,
  emergency_contact_name         text,
  emergency_contact_relationship text,
  emergency_contact_phone        text,
  created_at                     timestamptz not null default now(),
  created_by                     uuid,
  updated_at                     timestamptz not null default now(),
  updated_by                     uuid
);

comment on table public.employee_private is
  'WP4 personal details of an employee. Readable only by HR and by the person themself (RLS).';

-- ---------------------------------------------------------------------------------------------------------------
-- Rules
-- ---------------------------------------------------------------------------------------------------------------
-- Company default, number issued on insert, number never changed, same-company links.
-- Security definer: numbering_next() is not callable by signed-in users directly.
create or replace function public.employees_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.company_id := coalesce(new.company_id, public.default_company_id());
    if new.company_id is null then
      raise exception 'employee % needs a company', new.full_name using errcode = 'not_null_violation';
    end if;
    if coalesce(new.employee_no, '') = '' then
      new.employee_no := public.numbering_next(new.company_id, 'employee');
    end if;
  else
    if new.employee_no is distinct from old.employee_no then
      raise exception 'employee number % is never changed', old.employee_no using errcode = 'check_violation';
    end if;
    if new.company_id is distinct from old.company_id then
      raise exception 'an employee cannot move to another company' using errcode = 'check_violation';
    end if;
  end if;
  new.employee_no := upper(trim(new.employee_no));

  if new.department_id is not null
     and not exists (select 1 from public.departments d where d.id = new.department_id and d.company_id = new.company_id) then
    raise exception 'department must belong to the employee''s company' using errcode = 'check_violation';
  end if;
  if new.position_id is not null
     and not exists (select 1 from public.positions p where p.id = new.position_id and p.company_id = new.company_id) then
    raise exception 'position must belong to the employee''s company' using errcode = 'check_violation';
  end if;
  if new.manager_employee_id is not null then
    if not exists (select 1 from public.employees e where e.id = new.manager_employee_id and e.company_id = new.company_id) then
      raise exception 'manager must be an employee of the same company' using errcode = 'check_violation';
    end if;
    if tg_op = 'UPDATE' and exists (
      with recursive up as (
        select e.id, e.manager_employee_id from public.employees e where e.id = new.manager_employee_id
        union all
        select e.id, e.manager_employee_id from public.employees e join up on e.id = up.manager_employee_id
      ) cycle id set is_cycle using path
      select 1 from up where up.id = new.id
    ) then
      raise exception 'an employee cannot report to someone who reports to them' using errcode = 'check_violation';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists employees_before_write on public.employees;
create trigger employees_before_write
  before insert or update on public.employees
  for each row execute function public.employees_before_write();

drop trigger if exists employees_set_audit_fields on public.employees;
create trigger employees_set_audit_fields
  before insert or update on public.employees
  for each row execute function public.set_audit_fields();

drop trigger if exists employee_private_set_audit_fields on public.employee_private;
create trigger employee_private_set_audit_fields
  before insert or update on public.employee_private
  for each row execute function public.set_audit_fields();

create or replace function public.employees_no_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'employees are never deleted; set status to left with an end date'
    using errcode = 'check_violation';
end;
$$;

drop trigger if exists employees_no_delete on public.employees;
create trigger employees_no_delete
  before delete on public.employees
  for each row execute function public.employees_no_delete();

drop trigger if exists employee_private_no_delete on public.employee_private;
create trigger employee_private_no_delete
  before delete on public.employee_private
  for each row execute function public.employees_no_delete();

-- ---------------------------------------------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------------------------------------------
alter table public.employees enable row level security;
alter table public.employee_private enable row level security;

-- The register (name, number, department, position, status) is the company directory: everyone signed in reads it.
drop policy if exists employees_select on public.employees;
create policy employees_select on public.employees
  for select to authenticated using (true);

drop policy if exists employees_insert on public.employees;
create policy employees_insert on public.employees
  for insert to authenticated with check ((select public.is_hr()));

drop policy if exists employees_update on public.employees;
create policy employees_update on public.employees
  for update to authenticated using ((select public.is_hr())) with check ((select public.is_hr()));

-- Personal details: HR, or the person themself (read only).
drop policy if exists employee_private_select on public.employee_private;
create policy employee_private_select on public.employee_private
  for select to authenticated
  using (
    (select public.is_hr())
    or exists (select 1 from public.employees e where e.id = employee_id and e.profile_id = (select auth.uid()))
  );

drop policy if exists employee_private_insert on public.employee_private;
create policy employee_private_insert on public.employee_private
  for insert to authenticated with check ((select public.is_hr()));

drop policy if exists employee_private_update on public.employee_private;
create policy employee_private_update on public.employee_private
  for update to authenticated using ((select public.is_hr())) with check ((select public.is_hr()));

revoke all on public.employees, public.employee_private from anon;
grant select, insert, update on public.employees, public.employee_private to authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- Profiles -> employees, while the HR screens still edit profiles.
-- A profile that gets an employee ID gets an employee; HR fields follow the profile.
-- ---------------------------------------------------------------------------------------------------------------
create or replace function public.employees_status_from_profile(p_status text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when lower(coalesce(p_status, '')) in ('resigned', 'terminated', 'left', 'inactive', 'deactivated') then 'left'
    when lower(coalesce(p_status, '')) in ('on_leave', 'on leave', 'leave', 'suspended') then 'on_leave'
    else 'active'
  end;
$$;

create or replace function public.employees_sync_from_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_employee uuid;
  v_company uuid;
  v_status text := public.employees_status_from_profile(new.status);
begin
  select e.id into v_employee from public.employees e where e.profile_id = new.id;

  if v_employee is null then
    if coalesce(new.employee_id, '') = '' then
      return new;
    end if;
    v_company := coalesce(new.company_id, public.default_company_id());
    if v_company is null or not exists (
      select 1 from public.numbering_rules r where r.company_id = v_company and r.entity = 'employee' and r.is_active
    ) then
      return new; -- no company or no numbering rule yet: the profile stays as it is
    end if;
    insert into public.employees (
      company_id, legacy_employee_no, full_name, english_name, khmer_name, department_id, position_id,
      employment_type, join_date, end_date, status, work_email, profile_id
    ) values (
      v_company, new.employee_id, new.full_name, new.english_name, new.khmer_name,
      (select d.id from public.departments d where d.id = new.department_id and d.company_id = v_company),
      (select p.id from public.positions p where p.id = new.position_id and p.company_id = v_company),
      coalesce(nullif(new.employment_type, ''), 'permanent'), new.join_date,
      case when v_status = 'left' then coalesce(new.contract_end_date, current_date) end,
      v_status, new.email, new.id
    )
    returning id into v_employee;
  else
    update public.employees e set
      full_name       = new.full_name,
      english_name    = new.english_name,
      khmer_name      = new.khmer_name,
      department_id   = coalesce((select d.id from public.departments d where d.id = new.department_id and d.company_id = e.company_id), e.department_id),
      position_id     = coalesce((select p.id from public.positions p where p.id = new.position_id and p.company_id = e.company_id), e.position_id),
      employment_type = coalesce(nullif(new.employment_type, ''), e.employment_type),
      join_date       = new.join_date,
      status          = v_status,
      end_date        = case when v_status = 'left' then coalesce(e.end_date, new.contract_end_date, current_date) else e.end_date end,
      work_email      = new.email
    where e.id = v_employee
      and (e.full_name, e.english_name, e.khmer_name, e.department_id, e.position_id, e.employment_type, e.join_date, e.status, e.work_email)
          is distinct from
          (new.full_name, new.english_name, new.khmer_name,
           coalesce((select d.id from public.departments d where d.id = new.department_id and d.company_id = e.company_id), e.department_id),
           coalesce((select p.id from public.positions p where p.id = new.position_id and p.company_id = e.company_id), e.position_id),
           coalesce(nullif(new.employment_type, ''), e.employment_type), new.join_date, v_status, new.email);
  end if;

  insert into public.employee_private as ep (
    employee_id, gender, date_of_birth, nationality, phone, current_address, permanent_address,
    national_id_number, national_id_expiry, passport_number, passport_expiry, tax_identification_number,
    emergency_contact_name, emergency_contact_relationship, emergency_contact_phone
  ) values (
    v_employee, new.gender, new.date_of_birth, new.nationality, new.phone, coalesce(new.current_address, new.address),
    new.permanent_address, new.national_id_number, new.national_id_expiry, new.passport_number, new.passport_expiry,
    new.tax_identification_number, new.emergency_contact_name, new.emergency_contact_relationship, new.emergency_contact_phone
  )
  on conflict (employee_id) do update set
    gender = excluded.gender, date_of_birth = excluded.date_of_birth, nationality = excluded.nationality,
    phone = excluded.phone, current_address = excluded.current_address, permanent_address = excluded.permanent_address,
    national_id_number = excluded.national_id_number, national_id_expiry = excluded.national_id_expiry,
    passport_number = excluded.passport_number, passport_expiry = excluded.passport_expiry,
    tax_identification_number = excluded.tax_identification_number,
    emergency_contact_name = excluded.emergency_contact_name,
    emergency_contact_relationship = excluded.emergency_contact_relationship,
    emergency_contact_phone = excluded.emergency_contact_phone
  where (ep.gender, ep.date_of_birth, ep.nationality, ep.phone, ep.current_address, ep.permanent_address,
         ep.national_id_number, ep.national_id_expiry, ep.passport_number, ep.passport_expiry,
         ep.tax_identification_number, ep.emergency_contact_name, ep.emergency_contact_relationship, ep.emergency_contact_phone)
        is distinct from
        (excluded.gender, excluded.date_of_birth, excluded.nationality, excluded.phone, excluded.current_address,
         excluded.permanent_address, excluded.national_id_number, excluded.national_id_expiry, excluded.passport_number,
         excluded.passport_expiry, excluded.tax_identification_number, excluded.emergency_contact_name,
         excluded.emergency_contact_relationship, excluded.emergency_contact_phone);
  return new;
end;
$$;

comment on function public.employees_sync_from_profile() is
  'WP4: keeps an employee in step with its login profile while HR screens still edit profiles. Remove when they move to employees.';

drop trigger if exists zz_employees_sync on public.profiles;
create trigger zz_employees_sync
  after insert or update on public.profiles
  for each row execute function public.employees_sync_from_profile();

-- ---------------------------------------------------------------------------------------------------------------
-- Back-fill: one employee per profile with an employee ID. The running number of the old ID is kept
-- (EMP-2014-0001 -> EMP-0001); a repeated or missing running number gets the next free one.
-- ---------------------------------------------------------------------------------------------------------------
do $$
declare
  v_company uuid;
  v_max integer;
begin
  create temp table wp4_src on commit drop as
  select p.id as profile_id,
         coalesce(p.company_id, public.default_company_id()) as company_id,
         p.employee_id as legacy,
         nullif(substring(p.employee_id from '(\d+)\s*$'), '')::integer as n
  from public.profiles p
  where coalesce(p.employee_id, '') <> ''
    and not exists (select 1 from public.employees e where e.profile_id = p.id);

  if exists (select 1 from wp4_src where company_id is null) then
    raise exception 'profiles with an employee ID but no company: set profiles.company_id first';
  end if;

  create temp table wp4_numbered on commit drop as
  with ranked as (
    select s.*, row_number() over (partition by company_id, n order by legacy, profile_id) as rk
    from wp4_src s
  ),
  taken as (
    select company_id, coalesce(max(n) filter (where rk = 1), 0) as max_n from ranked group by company_id
  ),
  existing as (
    select company_id, max(nullif(substring(employee_no from '(\d+)$'), '')::integer) as max_e
    from public.employees group by company_id
  )
  select r.profile_id, r.company_id, r.legacy,
         case when r.rk = 1 and r.n is not null and not exists (
                select 1 from public.employees e where e.company_id = r.company_id
                  and nullif(substring(e.employee_no from '(\d+)$'), '')::integer = r.n)
              then r.n
              else greatest(t.max_n, coalesce(x.max_e, 0))
                   + row_number() over (partition by r.company_id, (r.rk = 1 and r.n is not null) order by r.legacy, r.profile_id)
         end as no
  from ranked r
  join taken t on t.company_id = r.company_id
  left join existing x on x.company_id = r.company_id;

  -- Insert with the number already set, so the numbering trigger does not issue one.
  insert into public.employees (
    company_id, employee_no, legacy_employee_no, full_name, english_name, khmer_name, department_id, position_id,
    employment_type, join_date, end_date, status, work_email, profile_id
  )
  select w.company_id, 'EMP-' || lpad(w.no::text, 4, '0'), w.legacy, p.full_name, p.english_name, p.khmer_name,
         (select d.id from public.departments d where d.id = p.department_id and d.company_id = w.company_id),
         (select x.id from public.positions x where x.id = p.position_id and x.company_id = w.company_id),
         coalesce(nullif(p.employment_type, ''), 'permanent'), p.join_date,
         case when public.employees_status_from_profile(p.status) = 'left' then coalesce(p.contract_end_date, current_date) end,
         public.employees_status_from_profile(p.status), p.email, p.id
  from wp4_numbered w
  join public.profiles p on p.id = w.profile_id;

  insert into public.employee_private (
    employee_id, gender, date_of_birth, nationality, phone, current_address, permanent_address,
    national_id_number, national_id_expiry, passport_number, passport_expiry, tax_identification_number,
    emergency_contact_name, emergency_contact_relationship, emergency_contact_phone
  )
  select e.id, p.gender, p.date_of_birth, p.nationality, p.phone, coalesce(p.current_address, p.address), p.permanent_address,
         p.national_id_number, p.national_id_expiry, p.passport_number, p.passport_expiry, p.tax_identification_number,
         p.emergency_contact_name, p.emergency_contact_relationship, p.emergency_contact_phone
  from public.employees e
  join public.profiles p on p.id = e.profile_id
  on conflict (employee_id) do nothing;

  -- The numbering counter starts after the highest number used, so no number is issued twice.
  for v_company, v_max in
    select e.company_id, max(nullif(substring(e.employee_no from '(\d+)$'), '')::integer)
    from public.employees e group by e.company_id
  loop
    insert into public.numbering_counters as c (rule_id, period, scope_key, last_value)
    select r.id, case when r.reset = 'yearly' then extract(year from now())::text else 'all' end, '', v_max
    from public.numbering_rules r
    where r.company_id = v_company and r.entity = 'employee'
    on conflict (rule_id, period, scope_key) do update set last_value = greatest(c.last_value, excluded.last_value);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------
-- Audit (WP1). Personal details are redacted in the log; the event still shows which field changed.
-- ---------------------------------------------------------------------------------------------------------------
select public.audit_enable('public.employees');
select public.audit_enable(
  'public.employee_private',
  array['gender', 'date_of_birth', 'nationality', 'phone', 'personal_email', 'current_address', 'permanent_address',
        'national_id_number', 'national_id_expiry', 'passport_number', 'passport_expiry', 'tax_identification_number',
        'emergency_contact_name', 'emergency_contact_relationship', 'emergency_contact_phone']
);
