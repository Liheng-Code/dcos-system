-- QS BoQ import (doc 02-08-00-45, DCOS build step 3). A checked CMED BoQ is saved as a draft revision;
-- accepting it writes the lines to the tender BOQ. Additive only. Writes go through the functions below.

create table public.qs_boq_imports (
  id               uuid primary key default gen_random_uuid(),
  tender_id        uuid not null references public.tender_register(id) on delete cascade,
  doc_no           text not null,
  discipline       text not null,
  revision         text not null,
  status_code      text not null default '',
  file_name        text not null,
  library_revision text not null default '',
  result           text not null check (result in ('pass', 'blocked')),
  findings         jsonb not null default '[]'::jsonb,
  line_count       integer not null default 0,
  net_total        numeric(15,2) not null default 0,
  state            text not null default 'draft' check (state in ('draft', 'accepted', 'superseded')),
  saved_by         uuid default auth.uid(),
  saved_at         timestamptz not null default now(),
  accepted_by      uuid,
  accepted_at      timestamptz,
  unique (tender_id, doc_no, revision, status_code)
);
create unique index qs_boq_imports_one_accepted on public.qs_boq_imports (tender_id, doc_no) where state = 'accepted';

create table public.qs_boq_import_lines (
  id             uuid primary key default gen_random_uuid(),
  import_id      uuid not null references public.qs_boq_imports(id) on delete cascade,
  line_key       text not null,
  excel_row      integer not null,
  building       text not null default '',
  level          text not null default '',
  floor_id       text not null default '',
  zone           text not null default '',
  element_id     text not null default '',
  library_code   text not null,
  section        text not null default '',
  sub_section    text not null default '',
  sub_element    text not null default '',
  description    text not null default '',
  unit           text not null default '',
  quantity       numeric(15,3) not null default 0,
  material_rate  numeric(15,4),
  labour_rate    numeric(15,4),
  plant_rate     numeric(15,4),
  amount         numeric(15,2),
  brand          text not null default '',
  remarks        text not null default '',
  budget_package text not null default '',
  unique (import_id, line_key)
);

alter table public.tender_boq_items
  add column if not exists qs_import_id uuid references public.qs_boq_imports(id) on delete set null,
  add column if not exists qs_std_code  text,
  add column if not exists qs_line_key  text;
create index if not exists idx_tbi_qs_import on public.tender_boq_items (qs_import_id) where qs_import_id is not null;

alter table public.qs_boq_imports enable row level security;
alter table public.qs_boq_import_lines enable row level security;

create policy qs_boq_imports_select on public.qs_boq_imports for select to authenticated
  using ((select public.qs_has_permission('tender', 'tender_boq', 'view'))
    or public.qs_has_project_permission('tender', 'tender_boq', 'view', public.qs_tender_project(tender_id)));

create policy qs_boq_import_lines_select on public.qs_boq_import_lines for select to authenticated
  using (exists (select 1 from public.qs_boq_imports i where i.id = import_id));

revoke insert, update, delete on public.qs_boq_imports, public.qs_boq_import_lines from anon, authenticated;

create or replace function public.qs_boq_import_can(p_tender_id uuid, p_field text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.qs_has_permission('tender', 'tender_boq', p_field), false)
      or coalesce(public.qs_has_project_permission('tender', 'tender_boq', p_field, public.qs_tender_project(p_tender_id)), false)
$$;

-- Saves a checked BoQ. A draft with the same document, revision and status is replaced.
create or replace function public.qs_boq_import_save(p_payload jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_tender uuid := (p_payload->>'tender_id')::uuid;
  v_id     uuid;
begin
  if not public.qs_boq_import_can(v_tender, 'can_create') then
    raise exception 'You do not have permission to save a BoQ for this tender.' using errcode = 'insufficient_privilege';
  end if;
  if exists (select 1 from qs_boq_imports where tender_id = v_tender and doc_no = p_payload->>'doc_no'
      and revision = p_payload->>'revision' and status_code = coalesce(p_payload->>'status_code', '')
      and state <> 'draft') then
    raise exception 'This revision was already accepted. Give the BoQ a new revision or INT number.';
  end if;
  delete from qs_boq_imports where tender_id = v_tender and doc_no = p_payload->>'doc_no'
    and revision = p_payload->>'revision' and status_code = coalesce(p_payload->>'status_code', '');

  insert into qs_boq_imports (tender_id, doc_no, discipline, revision, status_code, file_name,
    library_revision, result, findings)
  values (v_tender, p_payload->>'doc_no', p_payload->>'discipline', p_payload->>'revision',
    coalesce(p_payload->>'status_code', ''), p_payload->>'file_name',
    coalesce(p_payload->>'library_revision', ''), p_payload->>'result', coalesce(p_payload->'findings', '[]'::jsonb))
  returning id into v_id;

  insert into qs_boq_import_lines (import_id, line_key, excel_row, building, level, floor_id, zone, element_id,
    library_code, section, sub_section, sub_element, description, unit, quantity, material_rate, labour_rate,
    plant_rate, amount, brand, remarks, budget_package)
  select v_id, l.line_key, l.excel_row, l.building, l.level, l.floor_id, l.zone, l.element_id, l.library_code,
    l.section, l.sub_section, l.sub_element, l.description, l.unit, l.quantity, l.material_rate, l.labour_rate,
    l.plant_rate, l.amount, l.brand, l.remarks, l.budget_package
  from jsonb_populate_recordset(null::qs_boq_import_lines, p_payload->'lines') l;

  update qs_boq_imports set
    line_count = (select count(*) from qs_boq_import_lines where import_id = v_id),
    net_total  = (select coalesce(sum(amount), 0) from qs_boq_import_lines where import_id = v_id)
  where id = v_id;
  return v_id;
end $$;

-- Writes a passing draft to the tender BOQ. Only lines imported from the same BoQ document are touched:
-- matched lines are updated in place, new ones added, missing ones set to quantity 0. The tender price lock
-- (tender_lock_guard) still applies.
create or replace function public.qs_boq_import_accept(p_import_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_import  qs_boq_imports%rowtype;
  v_removed integer;
  v_updated integer;
  v_added   integer;
  v_uncoded integer;
begin
  select * into v_import from qs_boq_imports where id = p_import_id for update;
  if not found then raise exception 'The draft no longer exists.'; end if;
  if not (public.qs_boq_import_can(v_import.tender_id, 'edit')
      and public.qs_boq_import_can(v_import.tender_id, 'can_create')) then
    raise exception 'You do not have permission to accept a BoQ for this tender.' using errcode = 'insufficient_privilege';
  end if;
  if v_import.state <> 'draft' then raise exception 'Only a draft can be accepted.'; end if;
  if v_import.result <> 'pass' then raise exception 'A blocked BoQ cannot be accepted. Resolve the blockers first.'; end if;
  if exists (select 1 from qs_boq_imports where tender_id = v_import.tender_id and doc_no = v_import.doc_no
      and state = 'accepted' and saved_at > v_import.saved_at) then
    raise exception 'A newer revision of this BoQ is already accepted.';
  end if;

  update tender_boq_items b set
    quantity = 0, qs_import_id = p_import_id,
    notes = 'Removed in ' || concat_ws('-', v_import.revision, nullif(v_import.status_code, ''))
  from qs_boq_imports m
  where b.tender_id = v_import.tender_id and b.qs_import_id = m.id and m.doc_no = v_import.doc_no
    and b.quantity <> 0
    and not exists (select 1 from qs_boq_import_lines l where l.import_id = p_import_id and l.line_key = b.qs_line_key);
  get diagnostics v_removed = row_count;

  update tender_boq_items b set
    qs_import_id = p_import_id, qs_std_code = l.library_code, section = l.section, sub_section = l.sub_section,
    sub_element = l.sub_element, description = l.description, unit = l.unit, quantity = l.quantity,
    material_net_cost = coalesce(l.material_rate, 0) + coalesce(l.plant_rate, 0), material_margin_pct = 0,
    labor_net_cost = coalesce(l.labour_rate, 0), labor_margin_pct = 0,
    unit_rate = round(coalesce(l.material_rate, 0) + coalesce(l.plant_rate, 0), 2) + round(coalesce(l.labour_rate, 0), 2),
    building_code = l.building, level = l.level, element_id = l.element_id, brand = l.brand, notes = l.remarks,
    -- a budget code already on the line (also one chosen in DCOS) is kept
    budget_code_id = coalesce(b.budget_code_id,
      (select c.id from budget_codes c where c.code = l.budget_package and c.is_active))
  from qs_boq_import_lines l, qs_boq_imports m
  where l.import_id = p_import_id and b.tender_id = v_import.tender_id and b.qs_import_id = m.id
    and m.doc_no = v_import.doc_no and b.qs_line_key = l.line_key;
  get diagnostics v_updated = row_count;

  with fresh as (
    select l.*, row_number() over (partition by l.library_code order by l.excel_row) as n
    from qs_boq_import_lines l
    where l.import_id = p_import_id
      and not exists (select 1 from tender_boq_items b
        where b.tender_id = v_import.tender_id and b.qs_import_id = p_import_id and b.qs_line_key = l.line_key)
  ), last_no as (
    -- item_code is unique per tender: <Library Code>-<running number>
    select f.library_code, coalesce(max(substring(b.item_code from '-([0-9]+)$')::integer), 0) as used
    from (select distinct library_code from fresh) f
    left join tender_boq_items b on b.tender_id = v_import.tender_id
      and left(b.item_code, length(f.library_code) + 1) = f.library_code || '-'
    group by f.library_code
  )
  insert into tender_boq_items (tender_id, item_code, discipline, section, sub_section, sub_element, description,
    unit, quantity, material_net_cost, material_margin_pct, labor_net_cost, labor_margin_pct, unit_rate,
    building_code, level, element_id, brand, notes, sort_order, qs_import_id, qs_std_code, qs_line_key, budget_code_id)
  select v_import.tender_id, f.library_code || '-' || lpad((n.used + f.n)::text, 3, '0'),
    case v_import.discipline when 'CS' then 'Civil and Structure' when 'ARC' then 'Architecture'
      when 'GEN' then 'General' else v_import.discipline end,
    f.section, f.sub_section, f.sub_element, f.description, f.unit, f.quantity,
    coalesce(f.material_rate, 0) + coalesce(f.plant_rate, 0), 0, coalesce(f.labour_rate, 0), 0,
    round(coalesce(f.material_rate, 0) + coalesce(f.plant_rate, 0), 2) + round(coalesce(f.labour_rate, 0), 2),
    f.building, f.level, f.element_id, f.brand, f.remarks, f.excel_row, p_import_id, f.library_code, f.line_key,
    (select c.id from budget_codes c where c.code = f.budget_package and c.is_active)
  from fresh f join last_no n using (library_code);
  get diagnostics v_added = row_count;

  update qs_boq_imports set state = 'superseded'
    where tender_id = v_import.tender_id and doc_no = v_import.doc_no and state = 'accepted';
  update qs_boq_imports set state = 'accepted', accepted_by = auth.uid(), accepted_at = now()
    where id = p_import_id;

  select count(*) into v_uncoded from tender_boq_items b
    where b.tender_id = v_import.tender_id and b.qs_import_id = p_import_id and b.budget_code_id is null and b.quantity <> 0;

  return jsonb_build_object('added', v_added, 'updated', v_updated, 'removed', v_removed, 'uncoded', v_uncoded);
end $$;

create or replace function public.qs_boq_import_discard(p_import_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_tender uuid;
begin
  select tender_id into v_tender from qs_boq_imports where id = p_import_id and state = 'draft';
  if not found then raise exception 'Only a draft can be deleted.'; end if;
  if not public.qs_boq_import_can(v_tender, 'can_create') then
    raise exception 'You do not have permission to delete this draft.' using errcode = 'insufficient_privilege';
  end if;
  delete from qs_boq_imports where id = p_import_id;
end $$;

revoke execute on function public.qs_boq_import_can(uuid, text), public.qs_boq_import_save(jsonb),
  public.qs_boq_import_accept(uuid), public.qs_boq_import_discard(uuid) from public, anon;
grant execute on function public.qs_boq_import_can(uuid, text), public.qs_boq_import_save(jsonb),
  public.qs_boq_import_accept(uuid), public.qs_boq_import_discard(uuid) to authenticated;
