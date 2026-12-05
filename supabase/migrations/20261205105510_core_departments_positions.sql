-- WP3 Departments and positions (Construction-DCOS v1.0, plan section 4, ADR-001 D3).
--
-- Additive only. Extends the existing public.departments and public.positions tables:
--   * company, M-codes (departments), authority level (positions), active flag, sort order, created_by / updated_by
--   * codes unique per company (any case); code format checks
--   * a department or position that is in use is never deleted: set it inactive
--   * no loops in the department tree or the position reporting lines
--   * departments.head_position_id: the position that heads the department
--   * public.seed_company_org(company): the 15 approved departments and one head position each
--   * reference_lists.department_code (WP2) now points at a real department of the same company
--
-- Existing policies (HR Manager / admin may change) are kept; WP5 moves them to scoped permissions.
-- Both tables are already in the central audit log (WP1).

-- ---------------------------------------------------------------------------------------------------------------
-- Company of the current user, or the only company when there is just one. Used to fill company_id on insert,
-- so the existing screens keep working without sending it.
-- ---------------------------------------------------------------------------------------------------------------
create or replace function public.default_company_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select p.company_id from public.profiles p where p.id = auth.uid()),
    (select c.id from public.companies c where (select count(*) from public.companies) = 1)
  );
$$;

comment on function public.default_company_id() is
  'WP3: the signed-in user''s company, or the only company when the database holds one. Null when neither applies.';

revoke all on function public.default_company_id() from public, anon;
grant execute on function public.default_company_id() to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------------------------
-- Departments
-- ---------------------------------------------------------------------------------------------------------------
alter table public.departments add column if not exists company_id uuid references public.companies (id) on delete restrict;
alter table public.departments add column if not exists mcodes text[] not null default '{}';
alter table public.departments add column if not exists is_active boolean not null default true;
alter table public.departments add column if not exists sort_order integer not null default 0;
alter table public.departments add column if not exists created_by uuid;
alter table public.departments add column if not exists updated_by uuid;

update public.departments set company_id = public.default_company_id() where company_id is null;

-- ---------------------------------------------------------------------------------------------------------------
-- Positions
-- ---------------------------------------------------------------------------------------------------------------
alter table public.positions add column if not exists company_id uuid references public.companies (id) on delete restrict;
alter table public.positions add column if not exists authority_level text;
alter table public.positions add column if not exists is_active boolean not null default true;
alter table public.positions add column if not exists sort_order integer not null default 0;
alter table public.positions add column if not exists created_by uuid;
alter table public.positions add column if not exists updated_by uuid;

update public.positions p set company_id = d.company_id
from public.departments d
where d.id = p.department_id and p.company_id is null;

alter table public.departments add column if not exists head_position_id uuid references public.positions (id) on delete set null;

comment on column public.departments.company_id is 'WP3 owning company. Filled from the user''s company when not given.';
comment on column public.departments.mcodes is 'WP3 DCOS modules (M00 to M15) this department owns.';
comment on column public.departments.is_active is 'WP3 a department in use is never deleted; set it inactive.';
comment on column public.departments.head_position_id is 'WP3 the position that heads the department.';
comment on column public.positions.company_id is 'WP3 owning company; always the department''s company.';
comment on column public.positions.authority_level is 'WP3 authority level L1 (Managing Director) to L6 (Employee), matching the role codes.';
comment on column public.positions.is_active is 'WP3 a position in use is never deleted; set it inactive.';

-- Constraints (guarded, so the migration can be run again).
do $$
begin
  if exists (select 1 from public.departments where company_id is null) then
    raise exception 'departments without a company: set company_id before running this migration';
  end if;
  alter table public.departments alter column company_id set not null;
  alter table public.positions alter column company_id set not null;

  if not exists (select 1 from pg_constraint where conname = 'departments_company_code_key') then
    alter table public.departments add constraint departments_company_code_key unique (company_id, department_code);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'departments_code_format_check') then
    alter table public.departments add constraint departments_code_format_check
      check (department_code ~ '^[A-Z][A-Z0-9_-]{0,15}$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'departments_mcodes_check') then
    alter table public.departments add constraint departments_mcodes_check
      check (array_to_string(mcodes, ',') ~ '^(M(0[0-9]|1[0-5])(,|$))*$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'departments_not_own_parent_check') then
    alter table public.departments add constraint departments_not_own_parent_check check (parent_id is distinct from id);
  end if;

  if not exists (select 1 from pg_constraint where conname = 'positions_company_code_key') then
    alter table public.positions add constraint positions_company_code_key unique (company_id, position_code);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'positions_code_format_check') then
    alter table public.positions add constraint positions_code_format_check
      check (position_code ~ '^[A-Z][A-Z0-9_-]{1,23}$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'positions_authority_level_check') then
    alter table public.positions add constraint positions_authority_level_check
      check (authority_level is null or authority_level in ('L1', 'L2', 'L3', 'L4', 'L5', 'L6'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'positions_not_own_manager_check') then
    alter table public.positions add constraint positions_not_own_manager_check
      check (reports_to_position_id is distinct from id);
  end if;
end;
$$;

create unique index if not exists departments_company_code_upper_key on public.departments (company_id, upper(department_code));
create unique index if not exists positions_company_code_upper_key on public.positions (company_id, upper(position_code));
create index if not exists departments_company_idx on public.departments (company_id, sort_order);
create index if not exists positions_company_idx on public.positions (company_id, department_id, sort_order);
create index if not exists departments_head_position_idx on public.departments (head_position_id);

-- ---------------------------------------------------------------------------------------------------------------
-- Row rules: company, audit fields, no loops, same company
-- ---------------------------------------------------------------------------------------------------------------
create or replace function public.departments_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.company_id := coalesce(new.company_id, public.default_company_id());
  if new.company_id is null then
    raise exception 'department % needs a company', new.department_code using errcode = 'not_null_violation';
  end if;
  new.department_code := upper(trim(new.department_code));

  if new.parent_id is not null then
    if not exists (select 1 from public.departments p where p.id = new.parent_id and p.company_id = new.company_id) then
      raise exception 'parent department must belong to the same company' using errcode = 'check_violation';
    end if;
    if tg_op = 'UPDATE' and exists (
      with recursive up as (
        select d.id, d.parent_id from public.departments d where d.id = new.parent_id
        union all
        select d.id, d.parent_id from public.departments d join up on d.id = up.parent_id
      ) cycle id set is_cycle using path
      select 1 from up where up.id = new.id
    ) then
      raise exception 'department % cannot report to its own sub-department', new.department_code
        using errcode = 'check_violation';
    end if;
  end if;

  if new.head_position_id is not null
     and not exists (select 1 from public.positions p where p.id = new.head_position_id and p.department_id = new.id) then
    raise exception 'the head position must belong to the department' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

drop trigger if exists departments_before_write on public.departments;
create trigger departments_before_write
  before insert or update on public.departments
  for each row execute function public.departments_before_write();

drop trigger if exists departments_set_audit_fields on public.departments;
create trigger departments_set_audit_fields
  before insert or update on public.departments
  for each row execute function public.set_audit_fields();

create or replace function public.positions_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_company uuid;
begin
  select d.company_id into v_company from public.departments d where d.id = new.department_id;
  if v_company is null then
    raise exception 'position % needs a department', new.position_code using errcode = 'foreign_key_violation';
  end if;
  if new.company_id is not null and new.company_id <> v_company then
    raise exception 'position % must belong to its department''s company', new.position_code using errcode = 'check_violation';
  end if;
  new.company_id := v_company;
  new.position_code := upper(trim(new.position_code));

  if new.reports_to_position_id is not null then
    if not exists (select 1 from public.positions p where p.id = new.reports_to_position_id and p.company_id = new.company_id) then
      raise exception 'a position can only report to a position in the same company' using errcode = 'check_violation';
    end if;
    if tg_op = 'UPDATE' and exists (
      with recursive up as (
        select p.id, p.reports_to_position_id from public.positions p where p.id = new.reports_to_position_id
        union all
        select p.id, p.reports_to_position_id from public.positions p join up on p.id = up.reports_to_position_id
      ) cycle id set is_cycle using path
      select 1 from up where up.id = new.id
    ) then
      raise exception 'position % cannot report to a position that reports to it', new.position_code
        using errcode = 'check_violation';
    end if;
  end if;

  -- A position that heads its department cannot move to another department.
  if tg_op = 'UPDATE' and new.department_id <> old.department_id
     and exists (select 1 from public.departments d where d.head_position_id = new.id) then
    raise exception 'position % heads its department; choose another head first', new.position_code
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

drop trigger if exists positions_before_write on public.positions;
create trigger positions_before_write
  before insert or update on public.positions
  for each row execute function public.positions_before_write();

drop trigger if exists positions_set_audit_fields on public.positions;
create trigger positions_set_audit_fields
  before insert or update on public.positions
  for each row execute function public.set_audit_fields();

-- ---------------------------------------------------------------------------------------------------------------
-- A department or position in use is never deleted.
-- ---------------------------------------------------------------------------------------------------------------
create or replace function public.departments_no_delete_in_use()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_reason text;
begin
  v_reason := case
    when exists (select 1 from public.profiles p where p.department_id = old.id) then 'it has staff'
    when exists (select 1 from public.positions p where p.department_id = old.id) then 'it has positions'
    when exists (select 1 from public.departments d where d.parent_id = old.id) then 'it has sub-departments'
    when exists (select 1 from public.teams t where t.department_id = old.id) then 'it has teams'
    when exists (select 1 from public.reference_lists r
                 where r.company_id = old.company_id and r.department_code = old.department_code)
      then 'it owns company folders or project sections'
  end;
  if v_reason is not null then
    raise exception 'department % cannot be deleted because %; set it inactive instead', old.department_code, v_reason
      using errcode = 'check_violation';
  end if;
  return old;
end;
$$;

drop trigger if exists departments_no_delete_in_use on public.departments;
create trigger departments_no_delete_in_use
  before delete on public.departments
  for each row execute function public.departments_no_delete_in_use();

create or replace function public.positions_no_delete_in_use()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_reason text;
begin
  v_reason := case
    when exists (select 1 from public.profiles p where p.position_id = old.id) then 'staff hold it'
    when exists (select 1 from public.positions p where p.reports_to_position_id = old.id) then 'other positions report to it'
    when exists (select 1 from public.departments d where d.head_position_id = old.id) then 'it heads a department'
  end;
  if v_reason is not null then
    raise exception 'position % cannot be deleted because %; set it inactive instead', old.position_code, v_reason
      using errcode = 'check_violation';
  end if;
  return old;
end;
$$;

drop trigger if exists positions_no_delete_in_use on public.positions;
create trigger positions_no_delete_in_use
  before delete on public.positions
  for each row execute function public.positions_no_delete_in_use();

-- ---------------------------------------------------------------------------------------------------------------
-- The approved organisation: 15 departments (plan section 4, ADR-001 D3), one head position each.
-- Adds only what is missing; a department that already has M-codes is left as the company set it.
-- Returns the number of departments added or completed.
-- ---------------------------------------------------------------------------------------------------------------
create or replace function public.seed_company_org(p_company_id uuid)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  v_count integer := 0;
  v_rows integer;
begin
  if not exists (select 1 from public.companies where id = p_company_id) then
    raise exception 'company % not found', p_company_id;
  end if;

  create temp table if not exists pg_temp.wp3_departments (
    code text, name text, parent text, mcodes text[], head_code text, head_name text, head_level text,
    description text, sort integer
  ) on commit drop;
  truncate pg_temp.wp3_departments;
  insert into pg_temp.wp3_departments values
    ('MGT',  'Management',           null,  '{M00}',     'MGT-MD',  'Managing Director',               'L1', 'Company direction, governance and approvals',          1),
    ('BD',   'Business Development', 'MGT', '{M01}',     'BD-MGR',  'Business Development Manager',    'L4', 'Clients, leads, opportunities and proposals',          2),
    ('TND',  'Tender',               'MGT', '{M02}',     'TND-MGR', 'Tender Manager',                  'L4', 'Tender registration, pricing and submission',          3),
    ('PMO',  'Project Management',   'MGT', '{M03,M04}', 'PMO-PFM', 'Portfolio Manager',               'L2', 'Project portfolio and project delivery',               4),
    ('ENG',  'Engineering',          'PMO', '{M06}',     'ENG-MGR', 'Engineering Manager',             'L4', 'Design, engineering and technical review',             5),
    ('PLN',  'Planning',             'PMO', '{M05}',     'PLN-MGR', 'Planning Manager',                'L4', 'Programmes, schedules and progress',                   6),
    ('QS',   'QS & Commercial',      'MGT', '{M08}',     'QS-MGR',  'QS & Commercial Manager',         'L4', 'Cost estimates, BOQ, contracts and payments',          7),
    ('PRC',  'Procurement',          'MGT', '{M07}',     'PRC-MGR', 'Procurement Manager',             'L4', 'Suppliers, subcontractors and purchasing',             8),
    ('CON',  'Construction',         'PMO', '{M09}',     'CON-MGR', 'Construction Manager',            'L4', 'Site operations and daily reporting',                  9),
    ('QHSE', 'QA/QC & EHS',          'MGT', '{M10}',     'QHSE-MGR','QA/QC & EHS Manager',             'L4', 'Quality, health, safety and environment',              10),
    ('FIN',  'Finance',              'MGT', '{M11}',     'FIN-MGR', 'Finance Manager',                 'L4', 'Accounts, budgets, cash flow and tax',                 11),
    ('HR',   'HR & Administration',  'MGT', '{M12}',     'HR-MGR',  'HR & Administration Manager',     'L4', 'Staff, recruitment, attendance, leave and office',     12),
    ('IT',   'IT',                   'MGT', '{M14}',     'IT-MGR',  'IT Manager',                      'L4', 'Systems, DCOS, digital and AI',                        13),
    ('DC',   'Document Control',     'PMO', '{M13}',     'DC-MGR',  'Document Control Manager',        'L4', 'Document numbering, revisions and transmittals',       14),
    ('KM',   'Knowledge Management', 'MGT', '{M15}',     'KM-MGR',  'Knowledge Manager',               'L4', 'Templates, standards and lessons learned',             15);

  -- Departments: add missing ones; complete an existing one with the same code that has not been set up yet.
  insert into public.departments as d (company_id, department_code, department_name, description, mcodes, sort_order, is_active)
  select p_company_id, s.code, s.name, s.description, s.mcodes, s.sort, true
  from pg_temp.wp3_departments s
  on conflict (company_id, department_code) do update
    set department_name = excluded.department_name,
        description     = coalesce(d.description, excluded.description),
        mcodes          = excluded.mcodes,
        sort_order      = excluded.sort_order,
        is_active       = true
    where d.mcodes = '{}';
  get diagnostics v_count = row_count;

  update public.departments d set parent_id = p.id
  from pg_temp.wp3_departments s
  join public.departments p on p.company_id = p_company_id and p.department_code = s.parent
  where d.company_id = p_company_id and d.department_code = s.code and d.parent_id is null and s.parent is not null;

  -- Head positions, reporting to the head of the parent department.
  insert into public.positions (company_id, department_id, position_code, position_name, authority_level, sort_order)
  select p_company_id, d.id, s.head_code, s.head_name, s.head_level, s.sort
  from pg_temp.wp3_departments s
  join public.departments d on d.company_id = p_company_id and d.department_code = s.code
  on conflict (company_id, position_code) do nothing;

  update public.positions p set reports_to_position_id = boss.id
  from pg_temp.wp3_departments s
  join public.positions boss on boss.company_id = p_company_id
  join pg_temp.wp3_departments sb on sb.head_code = boss.position_code and sb.code = s.parent
  where p.company_id = p_company_id and p.position_code = s.head_code and p.reports_to_position_id is null;

  update public.departments d set head_position_id = p.id
  from pg_temp.wp3_departments s
  join public.positions p on p.company_id = p_company_id and p.position_code = s.head_code
  where d.company_id = p_company_id and d.department_code = s.code and d.head_position_id is null
    and p.department_id = d.id;
  get diagnostics v_rows = row_count;

  return v_count;
end;
$$;

comment on function public.seed_company_org(uuid) is
  'WP3: loads the 15 approved departments (ADR-001 D3) and one head position each into a company. Adds only what is missing.';

revoke all on function public.seed_company_org(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- WP2 link: a folder or project section names a real department of the same company.
-- A company that already has the WP2 lists gets the approved departments first, so the link holds.
-- ---------------------------------------------------------------------------------------------------------------
do $$
declare
  v_company uuid;
begin
  for v_company in select distinct company_id from public.reference_lists where department_code is not null loop
    perform public.seed_company_org(v_company);
  end loop;
  if not exists (select 1 from pg_constraint where conname = 'reference_lists_department_fkey') then
    alter table public.reference_lists add constraint reference_lists_department_fkey
      foreign key (company_id, department_code) references public.departments (company_id, department_code)
      on update cascade on delete restrict;
  end if;
end;
$$;

comment on column public.reference_lists.department_code is 'Owning department code; must be a department of the same company (WP3).';
