-- QS RBAC, step 4: permission matrix and row-level security for the QS libraries (company data).
--
-- Spec: docs/02-Modules/02-08-Quantity-Surveying/02-08-00-Module-Wide/02-08-00-41-QS-RBAC-Permission-Matrix.md §3.2,
-- §3.3, R4. Builds on 20261209100000.
--
-- Adds:
--   * role_permissions for qs: cost_library, qs_price_approval, qs_libraries, qs_cost_database (target matrix; roles not
--     in it have every flag off: D5 externals, D6 SYSADMIN).
--   * qs_has_any_permission(module, action, field): a valid role assignment at any scope (company or any project)
--     grants it. Libraries are company data, so a QS assigned to one project still uses them.
--   * Policies (replacing the open ones):
--       - Reference lists with no prices are readable by every signed-in user; changes need qs_libraries:
--         qs_cost_divisions, qs_cost_sections, qs_budget_section_elemental_map, dwl_material_divisions,
--         dwl_material_division_sections. dwl_material_categories (still edited on the Material Divisions page)
--         follows cost_library.
--       - Priced libraries are read with qs_libraries view (or tender_boq view, which the AI BOQ draft uses) and
--         changed with qs_libraries create / edit / delete: qs_cost_items, qs_description_library,
--         qs_element_library.
--       - Cost Database (tender_cost_databases, tender_cost_database_items) follows qs_cost_database. The creator of
--         a cost database may still edit and delete it, as before.
--
-- Not here (separate step, see the matrix): permission checks on the dwl_* cost library tables. They are already
-- limited to the user's company (externals have no company), but any internal user can change them. The QS WBS
-- template tables stay as they are: changes already need can_manage_master_libraries(), reading is open (structure,
-- no prices).

-- ---------------------------------------------------------------------------------------------------------------
-- 1. Permission function for company data
-- ---------------------------------------------------------------------------------------------------------------
create or replace function public.qs_has_any_permission(p_module text, p_action text, p_field text default 'view')
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1
    from role_assignments ra
    join role_permissions rp on rp.role_code = ra.role_code
    where ra.user_id = auth.uid()
      and ra.valid_from <= dcos_today()
      and (ra.valid_to is null or ra.valid_to >= dcos_today()) and ra.revoked_at is null
      and rp.module = p_module and rp.action = p_action
      and role_permission_field(rp, p_field)
  );
$$;
comment on function public.qs_has_any_permission(text, text, text) is
  'QS RBAC (02-08-00-41): permission from a role assignment at any scope. For company libraries. No admin bypass.';
revoke all on function public.qs_has_any_permission(text, text, text) from public;
grant execute on function public.qs_has_any_permission(text, text, text) to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------------------------
-- 2. Permission matrix (02-08-00-41 §3.2, §3.3). Flags: V C E D S A X. A single-role row wins over its group's row.
-- ---------------------------------------------------------------------------------------------------------------
create temp table qs_rbac_target (grp text, action text, flags text);
insert into qs_rbac_target values
  ('DIR','cost_library','VCEDX'), ('L3','cost_library','V'), ('QS','cost_library','VCEDX'), ('FIN','cost_library','V'),
  ('PO','cost_library','VCE'), ('ENG','cost_library','V'), ('STAFF','cost_library','V'), ('VIEW','cost_library','V'),

  ('DIR','qs_price_approval','VSAX'), ('L3','qs_price_approval','VS'), ('QS','qs_price_approval','VCESAX'),
  ('FIN','qs_price_approval','V'), ('PO','qs_price_approval','VCS'), ('ENG','qs_price_approval','VCS'),
  ('L6','qs_price_approval','VCS'), ('VIEW','qs_price_approval','V'),

  ('DIR','qs_libraries','VCEDX'), ('L3','qs_libraries','V'), ('QS','qs_libraries','VCEDX'), ('FIN','qs_libraries','V'),
  ('PO','qs_libraries','V'), ('ENG','qs_libraries','VCE'), ('STAFF','qs_libraries','V'), ('VIEW','qs_libraries','V'),

  ('DIR','qs_cost_database','VCEDX'), ('L3','qs_cost_database','VX'), ('QS','qs_cost_database','VCEDX'),
  ('FIN','qs_cost_database','VX'), ('PO','qs_cost_database','VX'), ('ENG','qs_cost_database','VX'),
  ('VIEW','qs_cost_database','V');

create temp table qs_rbac_groups (grp text, role_code text);
insert into qs_rbac_groups values
  ('DIR','L0'), ('DIR','L1'), ('DIR','L2'), ('DIR','PFM'),
  ('FIN','FM'), ('FIN','AC'),
  ('ENG','L4'), ('ENG','L5'), ('ENG','ENG'), ('ENG','PE'), ('ENG','BIM'),
  ('STAFF','L6'), ('STAFF','SS'), ('STAFF','SK'), ('STAFF','HSE'), ('STAFF','QA'), ('STAFF','DC'),
  ('STAFF','HR'), ('STAFF','HR_Manager');

update public.role_permissions
   set view = false, can_create = false, edit = false, delete = false, submit = false, approve = false,
       reject = false, export = false, scope = null
 where module = 'qs' and action in (select distinct action from qs_rbac_target);

insert into public.role_permissions (role_code, module, action, view, can_create, edit, delete, submit, approve, reject,
                                     export, transmit, configure, reassign, scope)
select distinct on (x.role_code, x.action)
       x.role_code, 'qs', x.action,
       x.flags like '%V%', x.flags like '%C%', x.flags like '%E%', x.flags like '%D%', x.flags like '%S%',
       x.flags like '%A%', x.flags like '%A%', x.flags like '%X%', false, false, false, 'company'
from (
  select coalesce(g.role_code, t.grp) as role_code, t.action, t.flags, (g.role_code is null) as single
  from qs_rbac_target t left join qs_rbac_groups g on g.grp = t.grp
) x
where exists (select 1 from public.roles r where r.code = x.role_code)
order by x.role_code, x.action, x.single desc
on conflict (role_code, module, action) do update
  set view = excluded.view, can_create = excluded.can_create, edit = excluded.edit, delete = excluded.delete,
      submit = excluded.submit, approve = excluded.approve, reject = excluded.reject, export = excluded.export,
      scope = excluded.scope;

insert into public.role_permissions (role_code, module, action, view, can_create, edit, delete, submit, approve, reject,
                                     export, transmit, configure, reassign, scope)
select r.code, 'qs', a.action, false, false, false, false, false, false, false, false, false, false, false, null
from public.roles r cross join (select distinct action from qs_rbac_target) a
on conflict (role_code, module, action) do nothing;

-- ---------------------------------------------------------------------------------------------------------------
-- 3. Policies
-- ---------------------------------------------------------------------------------------------------------------
-- "action:field,field|action:field" -> OR of qs_has_any_permission('qs', action, field); 'signed_in' -> any user.
create or replace function pg_temp.qs_lexpr(p_spec text) returns text language plpgsql as $$
declare
  v_part text; v_action text; v_field text; v_terms text[] := '{}';
begin
  if p_spec = 'signed_in' then return '(select auth.uid()) is not null'; end if;
  foreach v_part in array string_to_array(p_spec, '|') loop
    v_action := split_part(v_part, ':', 1);
    foreach v_field in array string_to_array(split_part(v_part, ':', 2), ',') loop
      v_terms := v_terms || format('(select public.qs_has_any_permission(%L, %L, %L))', 'qs', v_action, v_field);
    end loop;
  end loop;
  return array_to_string(v_terms, ' or ');
end $$;

create temp table qs_rbac_policies (tbl text, sel text, ins text, upd text, del text);
insert into qs_rbac_policies values
  ('qs_cost_divisions',              'signed_in', 'qs_libraries:can_create', 'qs_libraries:edit', 'qs_libraries:delete'),
  ('qs_cost_sections',               'signed_in', 'qs_libraries:can_create', 'qs_libraries:edit', 'qs_libraries:delete'),
  ('qs_budget_section_elemental_map','signed_in', 'qs_libraries:can_create', 'qs_libraries:edit', 'qs_libraries:delete'),
  ('dwl_material_divisions',         'signed_in', 'qs_libraries:can_create', 'qs_libraries:edit', 'qs_libraries:delete'),
  ('dwl_material_division_sections', 'signed_in', 'qs_libraries:can_create', 'qs_libraries:edit', 'qs_libraries:delete'),
  ('dwl_material_categories',        'signed_in', 'cost_library:can_create', 'cost_library:edit', 'cost_library:delete'),
  ('qs_cost_items',                  'qs_libraries:view|tender_boq_placeholder', 'qs_libraries:can_create',
                                     'qs_libraries:edit', 'qs_libraries:delete'),
  ('qs_description_library',         'qs_libraries:view|tender_boq_placeholder', 'qs_libraries:can_create',
                                     'qs_libraries:edit', 'qs_libraries:delete'),
  ('qs_element_library',             'qs_libraries:view|tender_boq_placeholder', 'qs_libraries:can_create',
                                     'qs_libraries:edit', 'qs_libraries:delete'),
  ('tender_cost_databases',          'qs_cost_database:view', 'qs_cost_database:can_create',
                                     'qs_cost_database:edit', 'qs_cost_database:delete'),
  ('tender_cost_database_items',     'qs_cost_database:view', 'qs_cost_database:can_create',
                                     'qs_cost_database:edit', 'qs_cost_database:edit');

do $$
declare
  r record; p record; n int := 0; v_sel text; v_upd text; v_del text;
  -- the AI BOQ draft (tender pricing) reads the description / element / cost item libraries
  v_tender_boq constant text := '(select public.qs_has_any_permission(''tender'', ''tender_boq'', ''view''))';
begin
  for r in select * from qs_rbac_policies loop
    for p in select policyname from pg_policies where schemaname = 'public' and tablename = r.tbl loop
      execute format('drop policy %I on public.%I', p.policyname, r.tbl);
    end loop;
    execute format('alter table public.%I enable row level security', r.tbl);

    v_sel := pg_temp.qs_lexpr(replace(r.sel, '|tender_boq_placeholder', ''));
    if r.sel like '%tender_boq_placeholder%' then v_sel := v_sel || ' or ' || v_tender_boq; end if;
    v_upd := pg_temp.qs_lexpr(r.upd);
    v_del := pg_temp.qs_lexpr(r.del);
    if r.tbl = 'tender_cost_databases' then
      -- the creator keeps edit and delete on their own cost database, if they may create one
      v_upd := v_upd || ' or (created_by = (select auth.uid()) and (select public.qs_has_any_permission(''qs'', ''qs_cost_database'', ''can_create'')))';
      v_del := v_del || ' or (created_by = (select auth.uid()) and (select public.qs_has_any_permission(''qs'', ''qs_cost_database'', ''can_create'')))';
    end if;

    execute format('create policy %I on public.%I for select to authenticated using (%s)', r.tbl || '_rbac_select', r.tbl, v_sel);
    execute format('create policy %I on public.%I for insert to authenticated with check (%s)',
                   r.tbl || '_rbac_insert', r.tbl, pg_temp.qs_lexpr(r.ins));
    execute format('create policy %I on public.%I for update to authenticated using (%s) with check (%s)',
                   r.tbl || '_rbac_update', r.tbl, v_upd, v_upd);
    execute format('create policy %I on public.%I for delete to authenticated using (%s)', r.tbl || '_rbac_delete', r.tbl, v_del);
    n := n + 1;
  end loop;
  raise notice 'QS RBAC: policies replaced on % library tables', n;
end $$;

drop table if exists qs_rbac_target, qs_rbac_groups, qs_rbac_policies;
