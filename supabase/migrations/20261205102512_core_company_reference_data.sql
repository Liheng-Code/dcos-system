-- WP2 Company and reference data (Construction-DCOS v1.0, ADR-001 D2 and D4; plan docs/00-System §2, §3, §5).
--
-- Additive only:
--   public.companies               + legal_name, trading_name, base_currency, timezone, status, document_prefix,
--                                    project_code_prefix; readable by every signed-in user
--   public.reference_lists         company folders, department subfolders, project sections, document areas,
--                                    document types and document statuses, with the folder/section → module and
--                                    owning department crosswalk
--   public.numbering_rules         one numbering pattern per company and entity (project, employee, client, ...)
--   public.numbering_counters      counters behind the rules; numbers are never reused
--   public.numbering_next()        issues the next number (row-locked, safe under concurrent calls)
--   public.numbering_format()      formats a pattern without issuing (preview)
--   public.seed_company_reference(company)  loads the approved lists and rules for one company
--
-- The approved lists come from OPC-MGT-STD-001 Filing and Revision Control Standard Rev 01 (04 December 2026)
-- and the project folder template 17_KNOWLEDGE\01_TEMPLATES\05_Project_Folder. This migration does not load them
-- into any company: the Construction-DCOS deployment seed calls seed_company_reference() for its company, so the
-- development database (a clone of another company) is left as it is.
--
-- Edits need admin_config.manage_tenant (configure). Every change is written to audit_events (WP1).

-- ---------------------------------------------------------------------------------------------------------------
-- Companies
-- ---------------------------------------------------------------------------------------------------------------
alter table public.companies add column if not exists legal_name text;
alter table public.companies add column if not exists trading_name text;
alter table public.companies add column if not exists base_currency text not null default 'USD';
alter table public.companies add column if not exists timezone text not null default 'Asia/Phnom_Penh';
alter table public.companies add column if not exists status text not null default 'active';
alter table public.companies add column if not exists document_prefix text;
alter table public.companies add column if not exists project_code_prefix text not null default 'DCOS';
alter table public.companies add column if not exists created_by uuid;
alter table public.companies add column if not exists updated_by uuid;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'companies_base_currency_check') then
    alter table public.companies add constraint companies_base_currency_check check (base_currency ~ '^[A-Z]{3}$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'companies_status_check') then
    alter table public.companies add constraint companies_status_check check (status in ('active', 'inactive'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'companies_document_prefix_check') then
    alter table public.companies add constraint companies_document_prefix_check
      check (document_prefix is null or document_prefix ~ '^[A-Z][A-Z0-9]{1,9}$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'companies_project_code_prefix_check') then
    alter table public.companies add constraint companies_project_code_prefix_check
      check (project_code_prefix ~ '^[A-Z][A-Z0-9]{1,9}$');
  end if;
end;
$$;

-- companies.code is already unique (constraint companies_code_key); this also refuses the same code in another case.
create unique index if not exists companies_code_upper_key on public.companies (upper(code));

comment on column public.companies.tax_id is 'VAT TIN (tax identification number).';
comment on column public.companies.document_prefix is 'Prefix of company document codes, e.g. OPC in OPC-QS-TMP-002 (OPC-MGT-STD-001).';
comment on column public.companies.project_code_prefix is 'Prefix of project IDs, e.g. DCOS in DCOS-2026-001.';

-- Shared "who and when" stamping for the v1.0 tables (filled by the database, not the browser).
create or replace function public.set_audit_fields()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := coalesce(new.created_at, now());
    new.created_by := coalesce(new.created_by, auth.uid());
  else
    new.created_at := old.created_at;
    new.created_by := old.created_by;
  end if;
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end;
$$;

drop trigger if exists companies_set_audit_fields on public.companies;
create trigger companies_set_audit_fields
  before insert or update on public.companies
  for each row execute function public.set_audit_fields();

-- Every signed-in user may read the company profile (name, codes, currency); only administrators change it
-- (existing policy "Admins can manage companies").
drop policy if exists companies_select_authenticated on public.companies;
create policy companies_select_authenticated on public.companies
  for select to authenticated
  using (true);

-- ---------------------------------------------------------------------------------------------------------------
-- Reference lists (with the folder / section crosswalk)
-- ---------------------------------------------------------------------------------------------------------------
create table if not exists public.reference_lists (
  id               uuid primary key default gen_random_uuid(),
  company_id       uuid not null references public.companies (id) on delete restrict,
  list_key         text not null,
  code             text not null,
  label            text not null,
  description      text,
  sort_order       integer not null default 0,
  module_key       text,
  department_code  text,
  doc_types        text[],
  is_active        boolean not null default true,
  created_at       timestamptz not null default now(),
  created_by       uuid,
  updated_at       timestamptz not null default now(),
  updated_by       uuid,
  constraint reference_lists_list_key_check check (list_key in (
    'company_folder', 'department_subfolder', 'project_section', 'document_area', 'document_type', 'document_status'
  )),
  constraint reference_lists_code_check check (code ~ '^[A-Z0-9][A-Z0-9_ ]{0,63}$'),
  constraint reference_lists_unique unique (company_id, list_key, code)
);

comment on table public.reference_lists is
  'WP2 approved reference lists per company (OPC-MGT-STD-001). Rows are never deleted: set is_active = false.';
comment on column public.reference_lists.module_key is 'Owning DCOS module (module manifest key), for folders and project sections.';
comment on column public.reference_lists.department_code is 'Owning department code (MGT, BD, ... KM, ADR-001 D3). Linked to departments in WP3.';
comment on column public.reference_lists.doc_types is 'Allowed document type codes; null means any.';

create index if not exists reference_lists_company_list_idx on public.reference_lists (company_id, list_key, sort_order);

drop trigger if exists reference_lists_set_audit_fields on public.reference_lists;
create trigger reference_lists_set_audit_fields
  before insert or update on public.reference_lists
  for each row execute function public.set_audit_fields();

create or replace function public.reference_lists_no_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'reference list entries are never deleted; set is_active = false instead'
    using errcode = 'check_violation';
end;
$$;

drop trigger if exists reference_lists_no_delete on public.reference_lists;
create trigger reference_lists_no_delete
  before delete on public.reference_lists
  for each row execute function public.reference_lists_no_delete();

alter table public.reference_lists enable row level security;

drop policy if exists reference_lists_select on public.reference_lists;
create policy reference_lists_select on public.reference_lists
  for select to authenticated using (true);

drop policy if exists reference_lists_insert on public.reference_lists;
create policy reference_lists_insert on public.reference_lists
  for insert to authenticated
  with check ((select public.has_permission('admin_config', 'manage_tenant', 'configure')));

drop policy if exists reference_lists_update on public.reference_lists;
create policy reference_lists_update on public.reference_lists
  for update to authenticated
  using ((select public.has_permission('admin_config', 'manage_tenant', 'configure')))
  with check ((select public.has_permission('admin_config', 'manage_tenant', 'configure')));

revoke all on public.reference_lists from anon;
grant select, insert, update on public.reference_lists to authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- Numbering
-- ---------------------------------------------------------------------------------------------------------------
create table if not exists public.numbering_rules (
  id           uuid primary key default gen_random_uuid(),
  company_id   uuid not null references public.companies (id) on delete restrict,
  entity       text not null,
  pattern      text not null,
  reset        text not null default 'never',
  start_value  integer not null default 1,
  description  text,
  is_active    boolean not null default true,
  created_at   timestamptz not null default now(),
  created_by   uuid,
  updated_at   timestamptz not null default now(),
  updated_by   uuid,
  constraint numbering_rules_entity_check check (entity in (
    'project', 'employee', 'client', 'company_document', 'project_document'
  )),
  constraint numbering_rules_reset_check check (reset in ('yearly', 'never')),
  constraint numbering_rules_pattern_check check (pattern ~ '\{N+\}'),
  constraint numbering_rules_start_check check (start_value >= 1),
  constraint numbering_rules_unique unique (company_id, entity)
);

comment on table public.numbering_rules is
  'WP2 numbering patterns. Tokens: {YYYY} year (company time zone), {N...} running number padded to the number of Ns, '
  'any other {TOKEN} is filled from the scope given to numbering_next() and keeps its own counter (e.g. {AREA}-{TYPE}).';

drop trigger if exists numbering_rules_set_audit_fields on public.numbering_rules;
create trigger numbering_rules_set_audit_fields
  before insert or update on public.numbering_rules
  for each row execute function public.set_audit_fields();

alter table public.numbering_rules enable row level security;

drop policy if exists numbering_rules_select on public.numbering_rules;
create policy numbering_rules_select on public.numbering_rules
  for select to authenticated using (true);

drop policy if exists numbering_rules_insert on public.numbering_rules;
create policy numbering_rules_insert on public.numbering_rules
  for insert to authenticated
  with check ((select public.has_permission('admin_config', 'manage_tenant', 'configure')));

drop policy if exists numbering_rules_update on public.numbering_rules;
create policy numbering_rules_update on public.numbering_rules
  for update to authenticated
  using ((select public.has_permission('admin_config', 'manage_tenant', 'configure')))
  with check ((select public.has_permission('admin_config', 'manage_tenant', 'configure')));

revoke all on public.numbering_rules from anon;
grant select, insert, update on public.numbering_rules to authenticated;

create table if not exists public.numbering_counters (
  rule_id     uuid not null references public.numbering_rules (id) on delete restrict,
  period      text not null,
  scope_key   text not null default '',
  last_value  integer not null,
  updated_at  timestamptz not null default now(),
  primary key (rule_id, period, scope_key)
);

comment on table public.numbering_counters is
  'Last number issued per rule, period (year or "all") and scope. Only numbering_next() writes it; it never goes down.';

alter table public.numbering_counters enable row level security;

drop policy if exists numbering_counters_select on public.numbering_counters;
create policy numbering_counters_select on public.numbering_counters
  for select to authenticated
  using ((select public.has_permission('admin_config', 'manage_tenant', 'configure')));

revoke all on public.numbering_counters from anon, authenticated;
grant select on public.numbering_counters to authenticated;

create or replace function public.numbering_counters_no_decrease()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'numbering counters are never deleted' using errcode = 'check_violation';
  end if;
  if new.last_value < old.last_value then
    raise exception 'numbering counters never go down (% to %)', old.last_value, new.last_value
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

drop trigger if exists numbering_counters_no_decrease on public.numbering_counters;
create trigger numbering_counters_no_decrease
  before update or delete on public.numbering_counters
  for each row execute function public.numbering_counters_no_decrease();

-- Fill a pattern. p_scope holds the {TOKEN} values; YYYY and the {N...} run are given separately.
create or replace function public.numbering_format(p_pattern text, p_year integer, p_value integer, p_scope jsonb default '{}')
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_out text := p_pattern;
  v_run text := substring(p_pattern from '\{(N+)\}');
  v_key text;
begin
  if v_run is null then
    raise exception 'numbering pattern % has no {N} run', p_pattern using errcode = 'check_violation';
  end if;
  v_out := replace(v_out, '{YYYY}', lpad(p_year::text, 4, '0'));
  v_out := replace(v_out, '{' || v_run || '}', lpad(p_value::text, greatest(length(v_run), length(p_value::text)), '0'));
  for v_key in select jsonb_object_keys(coalesce(p_scope, '{}'::jsonb)) loop
    v_out := replace(v_out, '{' || upper(v_key) || '}', upper(p_scope ->> v_key));
  end loop;
  if v_out ~ '\{[A-Z]+\}' then
    raise exception 'numbering pattern % needs a value for %', p_pattern, substring(v_out from '\{[A-Z]+\}')
      using errcode = 'check_violation';
  end if;
  return v_out;
end;
$$;

-- Issue the next number. The counter row is locked by the upsert, so two callers never get the same number,
-- and a number is never issued twice (a rolled-back caller leaves a gap, which is allowed).
create or replace function public.numbering_next(p_company_id uuid, p_entity text, p_scope jsonb default '{}')
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rule public.numbering_rules;
  v_tz text;
  v_year integer;
  v_period text;
  v_scope_key text := '';
  v_value integer;
  v_token text;
  v_prefix text;
begin
  select * into v_rule
  from public.numbering_rules r
  where r.company_id = p_company_id and r.entity = p_entity and r.is_active;
  if not found then
    raise exception 'no active numbering rule for % in company %', p_entity, p_company_id using errcode = 'no_data_found';
  end if;

  select c.timezone,
         case when p_entity = 'project' then c.project_code_prefix else c.document_prefix end
    into v_tz, v_prefix
  from public.companies c where c.id = p_company_id;
  v_year := extract(year from (now() at time zone coalesce(v_tz, 'Asia/Phnom_Penh')))::integer;
  v_period := case when v_rule.reset = 'yearly' then v_year::text else 'all' end;

  -- {PREFIX} comes from the company (project_code_prefix for projects, document_prefix otherwise).
  if v_rule.pattern like '%{PREFIX}%' then
    if coalesce(v_prefix, '') = '' then
      raise exception 'company % has no prefix for % numbers', p_company_id, p_entity using errcode = 'check_violation';
    end if;
    p_scope := coalesce(p_scope, '{}'::jsonb) || jsonb_build_object('PREFIX', v_prefix);
  end if;

  for v_token in
    select m[1] from regexp_matches(v_rule.pattern, '\{([A-Z]+)\}', 'g') as m
    where m[1] <> 'YYYY' and m[1] <> 'PREFIX' and m[1] !~ '^N+$'
  loop
    if coalesce(p_scope ->> lower(v_token), p_scope ->> v_token, '') = '' then
      raise exception 'numbering % needs a value for {%}', p_entity, v_token using errcode = 'check_violation';
    end if;
    v_scope_key := v_scope_key || v_token || '=' || upper(coalesce(p_scope ->> lower(v_token), p_scope ->> v_token)) || ';';
  end loop;

  insert into public.numbering_counters as c (rule_id, period, scope_key, last_value)
  values (v_rule.id, v_period, v_scope_key, v_rule.start_value)
  on conflict (rule_id, period, scope_key)
  do update set last_value = c.last_value + 1, updated_at = now()
  returning c.last_value into v_value;

  return public.numbering_format(
    v_rule.pattern, v_year, v_value,
    (select coalesce(jsonb_object_agg(upper(k), v), '{}'::jsonb) from jsonb_each_text(coalesce(p_scope, '{}'::jsonb)) as t(k, v))
  );
end;
$$;

revoke all on function public.numbering_next(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.numbering_next(uuid, text, jsonb) to service_role;
grant execute on function public.numbering_format(text, integer, integer, jsonb) to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------------------------
-- Approved lists for one company (idempotent: existing rows are left as they are)
-- ---------------------------------------------------------------------------------------------------------------
create or replace function public.seed_company_reference(p_company_id uuid)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  v_count integer;
begin
  insert into public.reference_lists (company_id, list_key, code, label, description, sort_order, module_key, department_code)
  select p_company_id, l.list_key, l.code, l.label, l.description, l.sort_order, l.module_key, l.department_code
  from (values
    -- Company folders (OPC-MGT-STD-001 Rev 01, Table 1)
    ('company_folder', '00_ORGANIZATION', 'Organization', 'Business plan, legal registration, licences, insurance and company profile', 0, 'administration', 'MGT'),
    ('company_folder', '01_MANAGEMENT', 'Management', 'Document control, meetings and official correspondence', 1, 'administration', 'MGT'),
    ('company_folder', '02_BUSINESS', 'Business', 'Client leads, enquiries, site visits, proposals and marketing', 2, null, 'BD'),
    ('company_folder', '03_FINANCE', 'Finance', 'Financial model, budgets, invoices, receipts, tax and bank records', 3, 'account', 'FIN'),
    ('company_folder', '04_HR', 'HR', 'Staff, recruitment, attendance and leave', 4, 'hr', 'HR'),
    ('company_folder', '05_POTENTIAL_PROJECTS', 'Potential projects', 'One folder for each registered project not yet awarded', 5, 'project', 'PMO'),
    ('company_folder', '06_ACTIVE_PROJECTS', 'Active projects', 'One folder for each awarded project in progress', 6, 'project', 'PMO'),
    ('company_folder', '07_COMPLETED_PROJECTS', 'Completed projects', 'Closed projects', 7, 'project', 'PMO'),
    ('company_folder', '08_DESIGN', 'Design', 'Design department files', 8, 'design', 'ENG'),
    ('company_folder', '09_ENGINEERING', 'Engineering', 'Engineering department files', 9, 'design', 'ENG'),
    ('company_folder', '10_MEP', 'MEP', 'MEP (mechanical, electrical and plumbing) department files', 10, 'design', 'ENG'),
    ('company_folder', '11_QUANTITY_SURVEYING', 'Quantity surveying', 'QS and cost department files', 11, 'qs', 'QS'),
    ('company_folder', '12_PLANNING', 'Planning', 'Planning department files', 12, 'planning', 'PLN'),
    ('company_folder', '13_PROCUREMENT', 'Procurement', 'Subcontractors and suppliers: prequalification, agreements and performance', 13, 'procurement', 'PRC'),
    ('company_folder', '14_CONSTRUCTION', 'Construction', 'Construction department files', 14, 'construction', 'CON'),
    ('company_folder', '15_QAQC_EHS', 'QA/QC and EHS', 'Quality, safety and environment department files', 15, 'construction', 'QHSE'),
    ('company_folder', '16_AI_DIGITAL', 'AI and digital', 'DCOS system, digital headquarters and AI notes', 16, null, 'IT'),
    ('company_folder', '17_KNOWLEDGE', 'Knowledge', 'Templates and reference knowledge', 17, null, 'KM'),
    ('company_folder', '18_ARCHIVE', 'Archive', 'Superseded and moved files', 18, 'document_control', 'DC'),
    ('company_folder', '99_INBOX', 'Inbox', 'Files waiting to be named and filed', 99, 'document_control', 'DC'),
    -- Department subfolders (Table 2)
    ('department_subfolder', '01_POLICY_SOP', 'Policy and SOP', 'Department policies and procedures', 1, null, null),
    ('department_subfolder', '02_BUSINESS_PLAN', 'Business plan', 'Department plan, targets and budget', 2, null, null),
    ('department_subfolder', '03_PLANNING', 'Planning', 'Department work plans and schedules', 3, null, null),
    ('department_subfolder', '04_REPORT', 'Report', 'Department reports', 4, null, null),
    ('department_subfolder', '05_STANDARD_DOCUMENT', 'Standard document', 'Department standards, forms and checklists', 5, null, null),
    ('department_subfolder', '06_REFERENCE_DOCUMENT', 'Reference document', 'Codes, specifications and outside references', 6, null, null),
    ('department_subfolder', '07_INTERNAL_SHARE', 'Internal share', 'Working files shared inside the company', 7, null, null),
    ('department_subfolder', '08_LIBRARY', 'Library', 'Books, papers and learning material', 8, null, null),
    -- Project sections (17_KNOWLEDGE\01_TEMPLATES\05_Project_Folder)
    ('project_section', '00_PROJECT_MANAGEMENT', 'Project management', null, 0, 'project', 'PMO'),
    ('project_section', '01_CONTRACT_COMMERCIAL', 'Contract and commercial', 'Accepted proposal and signed agreement', 1, 'qs', 'QS'),
    ('project_section', '02_ENGINEERING', 'Engineering', null, 2, 'design', 'ENG'),
    ('project_section', '03_PLANNING', 'Planning', null, 3, 'planning', 'PLN'),
    ('project_section', '04_PROCUREMENT', 'Procurement', null, 4, 'procurement', 'PRC'),
    ('project_section', '05_CONSTRUCTION', 'Construction', null, 5, 'construction', 'CON'),
    ('project_section', '06_QS_COST_CONTROL', 'QS and cost control', null, 6, 'qs', 'QS'),
    ('project_section', '07_QAQC_EHS', 'QA/QC and EHS', null, 7, 'construction', 'QHSE'),
    ('project_section', '08_DOCUMENT_CONTROL', 'Document control', null, 8, 'document_control', 'DC'),
    ('project_section', '09_FINANCE', 'Finance', null, 9, 'account', 'FIN'),
    ('project_section', '10_PROGRESS_REPORTING', 'Progress reporting', null, 10, 'reporting', 'PMO'),
    ('project_section', '11_HANDOVER', 'Handover', null, 11, 'project', 'PMO'),
    -- Document areas and types (Table 4 note)
    ('document_area', 'MGT', 'Management', null, 1, null, 'MGT'),
    ('document_area', 'BD', 'Business development', null, 2, null, 'BD'),
    ('document_area', 'PRJ', 'Project', null, 3, null, 'PMO'),
    ('document_area', 'QS', 'Quantity surveying', null, 4, null, 'QS'),
    ('document_area', 'FIN', 'Finance', null, 5, null, 'FIN'),
    ('document_area', 'HR', 'Human resources', null, 6, null, 'HR'),
    ('document_area', 'BRD', 'Brand', null, 7, null, null),
    ('document_type', 'PLN', 'Plan', null, 1, null, null),
    ('document_type', 'RPT', 'Report', null, 2, null, null),
    ('document_type', 'FRM', 'Form', null, 3, null, null),
    ('document_type', 'TMP', 'Template', null, 4, null, null),
    ('document_type', 'AGR', 'Agreement', null, 5, null, null),
    ('document_type', 'PRO', 'Proposal', null, 6, null, null),
    ('document_type', 'CHK', 'Checklist', null, 7, null, null),
    ('document_type', 'STD', 'Standard', null, 8, null, null),
    ('document_type', 'REG', 'Register', null, 9, null, null),
    -- Document statuses (Table 5)
    ('document_status', 'DRAFT', 'Draft', 'Being written. Not sent out.', 1, null, null),
    ('document_status', 'FOR REVIEW', 'For review', 'Complete and waiting for review. Only to the reviewer.', 2, null, null),
    ('document_status', 'APPROVED', 'Approved', 'Accepted by the approver. May be sent out.', 3, null, null)
  ) as l(list_key, code, label, description, sort_order, module_key, department_code)
  on conflict (company_id, list_key, code) do nothing;
  get diagnostics v_count = row_count;

  insert into public.numbering_rules (company_id, entity, pattern, reset, description)
  values
    (p_company_id, 'project', '{PREFIX}-{YYYY}-{NNN}', 'yearly', 'Project ID, e.g. DCOS-2026-001. Never reused, even when the project is not won.'),
    (p_company_id, 'employee', 'EMP-{NNNN}', 'never', 'Employee number (ADR-001 D4).'),
    (p_company_id, 'client', 'CLI-{NNNN}', 'never', 'Client code (ADR-001 D4).'),
    (p_company_id, 'company_document', '{PREFIX}-{AREA}-{TYPE}-{NNN}', 'never', 'Company document code, e.g. OPC-QS-TMP-002. One counter per area and type.'),
    (p_company_id, 'project_document', '{PROJECT}-{AREA}-{TYPE}-{NNN}', 'never', 'Project document code, e.g. DCOS-2026-001-QS-RPT-001. One counter per project, area and type.')
  on conflict (company_id, entity) do nothing;

  return v_count;
end;
$$;

revoke all on function public.seed_company_reference(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- Audit (WP1)
-- ---------------------------------------------------------------------------------------------------------------
select public.audit_enable('public.reference_lists'::regclass);
select public.audit_enable('public.numbering_rules'::regclass);
