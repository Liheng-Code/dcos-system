-- DCOS budget codes follow the CMED BoQ Standard Template (sheet "Budget"), owner decision 2026-12-11.
--
-- Some CMED code numbers mean something else than the same number in DCOS (A.02–A.08 sit one step later,
-- X.05 became Fire Certificate, F.09/F.10 are swapped). Each existing row keeps its id and takes the CMED
-- number for its meaning, so everything already linked to it (BOQ lines, element library, ...) keeps its
-- meaning. Then names follow CMED, missing CMED codes are added, and imported BoQ lines get their code.
-- DCOS-only codes (group headers x.00, C.12, Z.01.xx, Z.30.xx, Z.70) are kept.

-- The elemental map refers to codes by text: let it follow a renumbered code.
alter table public.qs_budget_section_elemental_map
  drop constraint qs_budget_section_elemental_map_budget_section_code_fkey,
  add constraint qs_budget_section_elemental_map_budget_section_code_fkey
    foreign key (budget_section_code) references public.budget_codes(code) on update cascade on delete cascade;

create temp table _cmed_renumber (old_code text primary key, new_code text not null unique) on commit drop;
insert into _cmed_renumber values
  ('A.02', 'A.03'),  -- Soil Investigation
  ('A.03', 'A.04'),  -- Mine / UXO Clearance
  ('A.04', 'A.05'),  -- Soil Levelling
  ('A.05', 'A.06'),  -- Demolition
  ('A.06', 'A.07'),  -- Cleaning
  ('A.07', 'A.08'),  -- Repair of Existing Services
  ('A.08', 'A.09'),  -- Renovation
  ('X.05', 'X.06'),  -- Green Mark / Green Building Certification
  ('F.09', 'F.10'),  -- Specialist Installations
  ('F.10', 'F.09');  -- Lift, Escalator and Conveyors

-- Two steps, because the new numbers are taken by other rows until they move too.
update public.budget_codes b set code = '~' || b.code from _cmed_renumber m where b.code = m.old_code;
update public.budget_codes b set code = m.new_code, updated_at = now() from _cmed_renumber m where b.code = '~' || m.old_code;

-- Columns that hold a budget code as text.
update public.procurement_pr_items t set budget_code = m.new_code from _cmed_renumber m where t.budget_code = m.old_code;
update public.procurement_prs t set budget_code = m.new_code from _cmed_renumber m where t.budget_code = m.old_code;
update public.procurement_budget_confirmation_items t set budget_code = m.new_code from _cmed_renumber m where t.budget_code = m.old_code;
update public.tender_cost_database_items t set budget_code = m.new_code from _cmed_renumber m where t.budget_code = m.old_code;

-- CMED codes DCOS did not have.
insert into public.budget_codes (code, code_letter, parent_code_id, code_level, description, sort_order)
values
  ('A.02', 'A', null, 2, 'Site Preparation', 0),
  ('A.10', 'A', null, 2, 'Specialist Groundworks', 0),
  ('B.05', 'B', null, 2, 'Stairs', 0),
  ('B.06', 'B', null, 2, 'Ramps', 0),
  ('B.07', 'B', null, 2, 'Roof', 0),
  ('D.04', 'D', null, 2, 'Raised Floor System', 0),
  ('E.09', 'E', null, 2, 'Fixed / Loose Furniture', 0),
  ('X.05', 'X', null, 2, 'Fire Certificate', 0),
  ('Z.30', 'Z', null, 2, 'Site Staff & Overheads', 0)
on conflict (code) do nothing;

-- Names as in the CMED sheet.
update public.budget_codes b set description = v.name, updated_at = now()
from (values
  ('A.01', 'Topography Survey'),
  ('A.02', 'Site Preparation'),
  ('A.03', 'Soil Investigation'),
  ('A.04', 'Mine / UXO Clearance'),
  ('A.05', 'Soil Levelling'),
  ('A.06', 'Demolition'),
  ('A.07', 'Cleaning'),
  ('A.08', 'Repair of Existing Services'),
  ('A.09', 'Renovation'),
  ('A.10', 'Specialist Groundworks'),
  ('B.01', 'Foundation / Piling'),
  ('B.02', 'Sub-structure'),
  ('B.03', 'Ground Floor'),
  ('B.04', 'Superstructure'),
  ('B.05', 'Stairs'),
  ('B.06', 'Ramps'),
  ('B.07', 'Roof'),
  ('C.01', 'Exterior Wall / Louvres'),
  ('C.02', 'Exterior Finishing'),
  ('C.03', 'Exterior Door'),
  ('C.04', 'Exterior Window'),
  ('C.05', 'Exterior Floor'),
  ('C.06', 'Exterior Soffit'),
  ('C.07', 'Exterior Stair / Ramp'),
  ('C.08', 'Roofing Cover'),
  ('C.09', 'Internal Wall / Partition'),
  ('C.10', 'Internal Door / Window / Louvres'),
  ('C.11', 'Special Installation'),
  ('D.01', 'Wall Finish'),
  ('D.02', 'Floor Finish'),
  ('D.03', 'Ceiling Finish'),
  ('D.04', 'Raised Floor System'),
  ('E.01', 'General Fitting'),
  ('E.02', 'Domestic Kitchen Fitting'),
  ('E.03', 'Special Purpose Fitting'),
  ('E.04', 'Signage'),
  ('E.05', 'Art'),
  ('E.06', 'Non-Mechanical and Non-Electrical Equipment'),
  ('E.07', 'Internal Planting'),
  ('E.08', 'Bird and Vermin Control'),
  ('E.09', 'Fixed / Loose Furniture'),
  ('F.01', 'Sanitary Installations'),
  ('F.02', 'AC System'),
  ('F.03', 'Mechanical Ventilation System (MV)'),
  ('F.04', 'MV Distribution System'),
  ('F.05', 'Electrical System'),
  ('F.06', 'ELV Installation'),
  ('F.07', 'Plumbing System'),
  ('F.08', 'Fire Fighting System'),
  ('F.09', 'Lift, Escalator and Conveyors'),
  ('F.10', 'Specialist Installations'),
  ('G.01', 'Site Preparation'),
  ('G.02', 'Roads, Paths, Paving, Surfacing'),
  ('G.03', 'Landscape'),
  ('G.04', 'Fence, Railing, Wall'),
  ('G.05', 'External Fixtures'),
  ('X.01', 'Construction Permit, Open / Close Site Permits'),
  ('X.02', 'CAR + DLP Insurance'),
  ('X.03', 'DLP 24-Month Budget'),
  ('X.04', 'EIA'),
  ('X.05', 'Fire Certificate'),
  ('X.06', 'Green Building Certification'),
  ('Z.01', 'Temporary Works'),
  ('Z.30', 'Site Staff & Overheads'),
  ('Z.50', 'Design Expenses')
) as v(code, name)
where b.code = v.code and b.description is distinct from v.name;

-- Z.30.01–Z.30.10 already exist as level-3 codes with no parent.
update public.budget_codes c set parent_code_id = p.id, updated_at = now()
from public.budget_codes p
where p.code = 'Z.30' and c.code like 'Z.30.%' and c.parent_code_id is null;

-- Listed in code order.
update public.budget_codes b set sort_order = s.n
from (select id, row_number() over (order by code) as n from public.budget_codes) s
where s.id = b.id and b.sort_order is distinct from s.n;

-- Imported BoQ lines without a budget code take it from their Budget Package; a code set by hand is kept.
-- "(allocate)" (provisional sums) is not a code and stays empty until a QS allocates it.
update public.tender_boq_items t set budget_code_id = b.id
from public.qs_boq_import_lines l
join public.budget_codes b on b.code = l.budget_package
where t.qs_import_id = l.import_id and t.qs_line_key = l.line_key and t.budget_code_id is null;
