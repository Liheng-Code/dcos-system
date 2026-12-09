-- QS RBAC, step 5: permission checks on writes to the dwl_* cost library.
--
-- Spec: docs/02-Modules/02-08-Quantity-Surveying/02-08-00-Module-Wide/02-08-00-41-QS-RBAC-Permission-Matrix.md §3.2,
-- §3.3, R4. Builds on 20261209130000 (qs_has_any_permission and the cost_library / qs_price_approval / qs_libraries
-- permission rows).
--
-- Until now every insert / update / delete policy on these tables only checked the user's company (tenant_id), so any
-- internal user could change rates. This migration keeps each existing write policy and its conditions (company,
-- draft-only delete) and adds a permission check to it ("existing condition AND permission"). Read policies do not
-- change: every internal user still reads rates (Planning, Work Library, estimating).
--
--   * Resources, rates, specs, photos, suppliers, quotations          -> cost_library
--   * Approved prices (dwl_resource_prices)                           -> cost_library edit, or qs_price_approval
--                                                                        approve (the price form saves an approved
--                                                                        price directly for approvers)
--   * Price submissions and their status events                       -> qs_price_approval (submit, approve)
--   * Assemblies, quick estimate projects / models / factors / snapshots -> qs_libraries
--   * Work items and their resources: the company-only write policies get qs_libraries; the existing
--     can_manage_master_libraries() policies (Work Library, Administration) stay as they are.
--
-- The approve / reject / verify / submit price RPCs are SECURITY DEFINER and check rights themselves; unchanged.

create temp table qs_rbac_dwl (tbl text, ins text, upd text, del text);
insert into qs_rbac_dwl values
  -- cost library
  ('dwl_resources',               'cost_library:can_create', 'cost_library:edit', 'cost_library:delete'),
  ('dwl_material_attributes',     'cost_library:can_create,edit', 'cost_library:edit', 'cost_library:edit'),
  ('dwl_labor_rate_attributes',   'cost_library:can_create,edit', 'cost_library:edit', 'cost_library:edit'),
  ('dwl_equipment_attributes',    'cost_library:can_create,edit', 'cost_library:edit', 'cost_library:edit'),
  ('dwl_subcon_attributes',       'cost_library:can_create,edit', 'cost_library:edit', 'cost_library:edit'),
  ('dwl_material_specs',          'cost_library:can_create,edit', 'cost_library:edit', 'cost_library:edit'),
  ('dwl_material_spec_revisions', 'cost_library:can_create,edit', 'cost_library:edit', 'cost_library:edit'),
  ('dwl_material_photos',         'cost_library:can_create,edit', 'cost_library:edit', 'cost_library:edit'),
  ('dwl_suppliers',               'cost_library:can_create', 'cost_library:edit', 'cost_library:delete'),
  ('dwl_supplier_profiles',       'cost_library:can_create,edit', 'cost_library:edit', 'cost_library:edit'),
  ('dwl_supplier_materials',      'cost_library:can_create,edit', 'cost_library:edit', 'cost_library:edit'),
  ('dwl_quotations',              'cost_library:can_create', 'cost_library:edit', 'cost_library:delete'),
  ('dwl_quotation_items',         'cost_library:can_create,edit', 'cost_library:edit', 'cost_library:edit'),
  -- prices
  ('dwl_resource_prices',         'cost_library:edit|qs_price_approval:approve', 'cost_library:edit|qs_price_approval:approve',
                                  'cost_library:delete'),
  ('dwl_price_submissions',       'qs_price_approval:can_create,submit', 'qs_price_approval:edit,submit,approve',
                                  'qs_price_approval:can_create,submit'),
  ('dwl_price_status_events',     'qs_price_approval:can_create,submit,approve', 'qs_price_approval:approve',
                                  'qs_price_approval:approve'),
  -- assemblies and quick estimate
  ('dwl_assemblies',              'qs_libraries:can_create', 'qs_libraries:edit', 'qs_libraries:delete'),
  ('dwl_assembly_costing',        'qs_libraries:can_create,edit', 'qs_libraries:edit', 'qs_libraries:edit'),
  ('dwl_assembly_crew',           'qs_libraries:can_create,edit', 'qs_libraries:edit', 'qs_libraries:edit'),
  ('dwl_assembly_equipment',      'qs_libraries:can_create,edit', 'qs_libraries:edit', 'qs_libraries:edit'),
  ('dwl_assembly_items',          'qs_libraries:can_create,edit', 'qs_libraries:edit', 'qs_libraries:edit'),
  ('dwl_assembly_layer_materials','qs_libraries:can_create,edit', 'qs_libraries:edit', 'qs_libraries:edit'),
  ('dwl_assembly_layer_specs',    'qs_libraries:can_create,edit', 'qs_libraries:edit', 'qs_libraries:edit'),
  ('dwl_assembly_layers',         'qs_libraries:can_create,edit', 'qs_libraries:edit', 'qs_libraries:edit'),
  ('dwl_assembly_specs',          'qs_libraries:can_create,edit', 'qs_libraries:edit', 'qs_libraries:edit'),
  ('dwl_projects',                'qs_libraries:can_create', 'qs_libraries:edit', 'qs_libraries:delete'),
  ('dwl_quantity_models',         'qs_libraries:can_create,edit', 'qs_libraries:edit', 'qs_libraries:edit'),
  ('dwl_model_factors',           'qs_libraries:can_create,edit', 'qs_libraries:edit', 'qs_libraries:edit'),
  ('dwl_project_snapshots',       'qs_libraries:can_create,edit', 'qs_libraries:edit', 'qs_libraries:edit'),
  -- work items (only their company-only policies; the master-library ones are left alone)
  ('dwl_work_items',              'qs_libraries:can_create', 'qs_libraries:edit', 'qs_libraries:delete'),
  ('dwl_work_item_resources',     'qs_libraries:can_create,edit', 'qs_libraries:edit', 'qs_libraries:edit');

-- "action:field,field|action:field" -> OR of (select qs_has_any_permission('qs', action, field))
create or replace function pg_temp.qs_dexpr(p_spec text) returns text language plpgsql as $$
declare
  v_part text; v_action text; v_field text; v_terms text[] := '{}';
begin
  foreach v_part in array string_to_array(p_spec, '|') loop
    v_action := split_part(v_part, ':', 1);
    foreach v_field in array string_to_array(split_part(v_part, ':', 2), ',') loop
      v_terms := v_terms || format('(select public.qs_has_any_permission(%L, %L, %L))', 'qs', v_action, v_field);
    end loop;
  end loop;
  return '(' || array_to_string(v_terms, ' or ') || ')';
end $$;

do $$
declare
  r record; p record; v_perm text; n int := 0;
begin
  for r in select * from qs_rbac_dwl loop
    for p in
      select policyname, cmd, qual, with_check
      from pg_policies
      where schemaname = 'public' and tablename = r.tbl and cmd in ('INSERT', 'UPDATE', 'DELETE', 'ALL')
        and coalesce(qual, '') || coalesce(with_check, '') !~ 'can_manage_master_libraries'
        and coalesce(qual, '') || coalesce(with_check, '') !~ 'qs_has_any_permission'   -- already done (re-run)
    loop
      if p.cmd = 'ALL' then
        raise exception 'QS RBAC: % has an ALL policy (%); handle it by hand', r.tbl, p.policyname;
      end if;
      v_perm := pg_temp.qs_dexpr(case p.cmd when 'INSERT' then r.ins when 'UPDATE' then r.upd else r.del end);
      if p.cmd = 'INSERT' then
        execute format('alter policy %I on public.%I with check ((%s) and %s)', p.policyname, r.tbl,
                       coalesce(p.with_check, 'true'), v_perm);
      elsif p.cmd = 'UPDATE' then
        execute format('alter policy %I on public.%I using ((%s) and %s) with check ((%s) and %s)', p.policyname, r.tbl,
                       coalesce(p.qual, 'true'), v_perm, coalesce(p.with_check, p.qual, 'true'), v_perm);
      else
        execute format('alter policy %I on public.%I using ((%s) and %s)', p.policyname, r.tbl,
                       coalesce(p.qual, 'true'), v_perm);
      end if;
      execute format('comment on policy %I on public.%I is %L', p.policyname, r.tbl,
                     'QS RBAC (02-08-00-41, 20261209140000): company check AND permission.');
      n := n + 1;
    end loop;
  end loop;
  raise notice 'QS RBAC: permission added to % dwl write policies', n;
end $$;

drop table if exists qs_rbac_dwl;
