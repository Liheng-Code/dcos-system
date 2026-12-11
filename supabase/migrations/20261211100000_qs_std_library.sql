-- QS Standard Library: the company library (CMED QS Standard) as a read-only copy in DCOS.
--
-- Plan: docs/02-Modules/02-08-Quantity-Surveying/02-08-00-Module-Wide/02-08-00-45 (DCOS build step 1).
-- The Excel library stays the master. DCOS is loaded from it through qs_std_library_load(); nothing else
-- writes these tables. Codes are never deleted (rule G3): an item missing from a later file is kept and
-- flagged in_latest = false. The other QS library tables are not touched. Additive only.

create table public.qs_std_revisions (
  id                 uuid primary key default gen_random_uuid(),
  revision           text not null,
  file_name          text,
  loaded_by          uuid references public.profiles(id) on delete set null,
  loaded_at          timestamptz not null default now(),
  item_count         integer not null default 0,
  unit_count         integer not null default 0,
  sub_element_count  integer not null default 0,
  items_added        integer not null default 0,
  items_changed      integer not null default 0,
  items_missing      integer not null default 0
);

create table public.qs_std_units (
  unit        text primary key,
  name        text not null,
  use_for     text,
  decimals    smallint not null default 2,
  aliases     text[] not null default '{}',
  sort_order  integer not null default 0
);

create table public.qs_std_sub_elements (
  code              text primary key,
  name              text not null,
  unit              text not null references public.qs_std_units(unit),
  attribute_labels  text[] not null default '{}',
  measurement_rule  text,
  included          text,
  excluded          text
);

create table public.qs_std_items (
  code               text primary key,
  discipline         text not null,
  section_code       text not null,
  section_name       text,
  sub_section_code   text not null,
  sub_section_name   text,
  sub_element_code   text not null references public.qs_std_sub_elements(code),
  sub_element_name   text,
  item_name          text,
  attributes         text[] not null default '{}',
  description        text not null,
  unit               text not null references public.qs_std_units(unit),
  status             text not null check (status in ('Approved', 'Draft', 'Obsolete')),
  budget_package     text,
  rfq_package        text,
  rev_added          text,
  date_added         text,
  notes              text,
  csi_section_code   text references public.csi_sections(code),
  in_latest          boolean not null default true,
  sort_order         integer not null default 0,
  updated_at         timestamptz not null default now()
);
create index qs_std_items_tree_idx on public.qs_std_items (discipline, section_code, sub_section_code);
create index qs_std_items_sub_element_idx on public.qs_std_items (sub_element_code);

comment on table public.qs_std_items is 'CMED QS Standard Library items, loaded from the Excel master. Codes are never deleted or re-used.';
comment on column public.qs_std_items.csi_section_code is 'Optional CSI mapping, kept across loads.';

-- Read: QS library viewers and master library managers. No write policies: loading goes through the function.
do $$
declare t text;
begin
  foreach t in array array['qs_std_revisions', 'qs_std_units', 'qs_std_sub_elements', 'qs_std_items'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy %I on public.%I for select to authenticated using (
         (select public.qs_has_any_permission(''qs'', ''qs_libraries'', ''view''))
         or (select public.can_manage_master_libraries()))', t || '_select', t);
    execute format('revoke insert, update, delete on public.%I from anon, authenticated', t);
    execute format('revoke select on public.%I from anon', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;

create or replace function public.qs_std_library_load(p_payload jsonb)
returns public.qs_std_revisions
language plpgsql security definer set search_path = public as $$
declare
  v_row      public.qs_std_revisions;
  v_added    integer;
  v_changed  integer;
  v_missing  integer;
begin
  if not coalesce(public.can_manage_master_libraries(), false) then
    raise exception 'QS_STD_FORBIDDEN: you cannot manage master libraries' using errcode = '42501';
  end if;
  if coalesce(p_payload->>'revision', '') = ''
     or coalesce(jsonb_array_length(p_payload->'items'), 0) = 0
     or coalesce(jsonb_array_length(p_payload->'units'), 0) = 0
     or coalesce(jsonb_array_length(p_payload->'sub_elements'), 0) = 0 then
    raise exception 'QS_STD_VALIDATION: revision, units, sub elements and items are all required' using errcode = 'P0001';
  end if;
  -- one load at a time
  perform pg_advisory_xact_lock(hashtext('qs_std_library_load'));

  insert into public.qs_std_units (unit, name, use_for, decimals, aliases, sort_order)
  select u.unit, u.name, u.use_for, u.decimals, coalesce(u.aliases, '{}'), u.sort_order
    from jsonb_to_recordset(p_payload->'units')
         as u(unit text, name text, use_for text, decimals smallint, aliases text[], sort_order integer)
  on conflict (unit) do update set name = excluded.name, use_for = excluded.use_for, decimals = excluded.decimals,
    aliases = excluded.aliases, sort_order = excluded.sort_order;

  insert into public.qs_std_sub_elements (code, name, unit, attribute_labels, measurement_rule, included, excluded)
  select s.code, s.name, s.unit, coalesce(s.attribute_labels, '{}'), s.measurement_rule, s.included, s.excluded
    from jsonb_to_recordset(p_payload->'sub_elements')
         as s(code text, name text, unit text, attribute_labels text[], measurement_rule text, included text, excluded text)
  on conflict (code) do update set name = excluded.name, unit = excluded.unit,
    attribute_labels = excluded.attribute_labels, measurement_rule = excluded.measurement_rule,
    included = excluded.included, excluded = excluded.excluded;

  create temp table _std_items on commit drop as
  select * from jsonb_to_recordset(p_payload->'items')
    as i(code text, discipline text, section_code text, section_name text, sub_section_code text,
         sub_section_name text, sub_element_code text, sub_element_name text, item_name text, attributes text[],
         description text, unit text, status text, budget_package text, rfq_package text, rev_added text,
         date_added text, notes text, sort_order integer);

  select count(*) into v_added from _std_items n
   where not exists (select 1 from public.qs_std_items o where o.code = n.code);
  select count(*) into v_changed from _std_items n join public.qs_std_items o using (code)
   where (o.description, o.unit, o.status, o.sub_element_code, o.budget_package, o.rfq_package)
         is distinct from (n.description, n.unit, n.status, n.sub_element_code, n.budget_package, n.rfq_package);

  insert into public.qs_std_items (code, discipline, section_code, section_name, sub_section_code, sub_section_name,
    sub_element_code, sub_element_name, item_name, attributes, description, unit, status, budget_package,
    rfq_package, rev_added, date_added, notes, sort_order)
  select code, discipline, section_code, section_name, sub_section_code, sub_section_name, sub_element_code,
    sub_element_name, item_name, coalesce(attributes, '{}'), description, unit, status, budget_package,
    rfq_package, rev_added, date_added, notes, sort_order
    from _std_items
  on conflict (code) do update set
    discipline = excluded.discipline, section_code = excluded.section_code, section_name = excluded.section_name,
    sub_section_code = excluded.sub_section_code, sub_section_name = excluded.sub_section_name,
    sub_element_code = excluded.sub_element_code, sub_element_name = excluded.sub_element_name,
    item_name = excluded.item_name, attributes = excluded.attributes, description = excluded.description,
    unit = excluded.unit, status = excluded.status, budget_package = excluded.budget_package,
    rfq_package = excluded.rfq_package, rev_added = excluded.rev_added, date_added = excluded.date_added,
    notes = excluded.notes, sort_order = excluded.sort_order, in_latest = true, updated_at = now();

  update public.qs_std_items o set in_latest = false, updated_at = now()
   where o.in_latest and not exists (select 1 from _std_items n where n.code = o.code);
  select count(*) into v_missing from public.qs_std_items where not in_latest;

  insert into public.qs_std_revisions (revision, file_name, loaded_by, item_count, unit_count, sub_element_count,
    items_added, items_changed, items_missing)
  values (p_payload->>'revision', p_payload->>'file_name', auth.uid(), jsonb_array_length(p_payload->'items'),
    jsonb_array_length(p_payload->'units'), jsonb_array_length(p_payload->'sub_elements'),
    v_added, v_changed, v_missing)
  returning * into v_row;

  drop table _std_items;
  return v_row;
end $$;
revoke all on function public.qs_std_library_load(jsonb) from public, anon;
grant execute on function public.qs_std_library_load(jsonb) to authenticated, service_role;
