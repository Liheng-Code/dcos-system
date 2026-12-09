-- QS RBAC, step 3: permission matrix and row-level security for Subcon Mgmt (subcontract*) and Contract Admin
-- (contract_register, contractual_notices, contract_employer_instructions, contract_correspondence, entitlement_register).
--
-- Spec: docs/02-Modules/02-08-Quantity-Surveying/02-08-00-Module-Wide/02-08-00-41-QS-RBAC-Permission-Matrix.md §3.5, §3.6.
-- Builds on 20261209100000 (qs_has_permission, qs_has_project_permission, qs_fill_project_from_parent).
--
-- Adds:
--   * Two new permission modules, 'subcontract' and 'contract_admin', with the target matrix. Every role gets a row;
--     roles not in the matrix have every flag off.
--     Beyond the matrix, so other modules keep working:
--       - SS, HSE, QA view subcontracts (Daily Reporting and back charges pick a project's subcontract);
--       - PE creates and submits contract notices (Planning raises EOT notices from the delay register through
--         create_eot_notice_from_delay, which runs with the user's rights).
--   * project_id on subcontract_items, subcontract_ipcs, subcontract_ipc_items, subcontract_variations,
--     subcontract_performance_notices, contractual_notices, contract_employer_instructions, contract_correspondence,
--     entitlement_register (D1), filled from the parent row. subcontract_back_charges already has project_id; it is
--     now filled from the subcontract too.
--   * Replaces every policy on these 12 tables with permission + project checks. Rows with no contract (and so no
--     project) are visible to company-scope roles only.
--
-- Deletes use the edit flag where the matrix gives no delete (drafts are removed while editing); R8 will limit
-- deletes to drafts. Not here: R5-R8, the libraries, QTO.

-- ---------------------------------------------------------------------------------------------------------------
-- 1. project_id on child tables (parents first, so grandchildren copy a filled value)
-- ---------------------------------------------------------------------------------------------------------------
alter table public.subcontract_items               add column if not exists project_id uuid references public.projects(id);
alter table public.subcontract_ipcs                add column if not exists project_id uuid references public.projects(id);
alter table public.subcontract_ipc_items           add column if not exists project_id uuid references public.projects(id);
alter table public.subcontract_variations          add column if not exists project_id uuid references public.projects(id);
alter table public.subcontract_performance_notices add column if not exists project_id uuid references public.projects(id);
alter table public.contractual_notices             add column if not exists project_id uuid references public.projects(id);
alter table public.contract_employer_instructions  add column if not exists project_id uuid references public.projects(id);
alter table public.contract_correspondence         add column if not exists project_id uuid references public.projects(id);
alter table public.entitlement_register            add column if not exists project_id uuid references public.projects(id);

update public.subcontract_items c set project_id = p.project_id from public.subcontracts p
 where p.id = c.subcontract_id and c.project_id is distinct from p.project_id;
update public.subcontract_ipcs c set project_id = p.project_id from public.subcontracts p
 where p.id = c.subcontract_id and c.project_id is distinct from p.project_id;
update public.subcontract_ipc_items c set project_id = p.project_id from public.subcontract_ipcs p
 where p.id = c.ipc_id and c.project_id is distinct from p.project_id;
update public.subcontract_variations c set project_id = p.project_id from public.subcontracts p
 where p.id = c.subcontract_id and c.project_id is distinct from p.project_id;
update public.subcontract_performance_notices c set project_id = p.project_id from public.subcontracts p
 where p.id = c.subcontract_id and c.project_id is distinct from p.project_id;
update public.subcontract_back_charges c set project_id = p.project_id from public.subcontracts p
 where p.id = c.subcontract_id and c.project_id is distinct from p.project_id;
update public.contractual_notices c set project_id = p.project_id from public.contract_register p
 where p.id = c.contract_id and c.project_id is distinct from p.project_id;
update public.contract_employer_instructions c set project_id = p.project_id from public.contract_register p
 where p.id = c.contract_id and c.project_id is distinct from p.project_id;
update public.contract_correspondence c set project_id = p.project_id from public.contract_register p
 where p.id = c.contract_id and c.project_id is distinct from p.project_id;
update public.entitlement_register c set project_id = p.project_id from public.contract_register p
 where p.id = c.contract_id and c.project_id is distinct from p.project_id;

do $$
declare
  r record;
begin
  for r in select * from (values
      ('subcontract_items',               'subcontracts',      'subcontract_id'),
      ('subcontract_ipcs',                'subcontracts',      'subcontract_id'),
      ('subcontract_ipc_items',           'subcontract_ipcs',  'ipc_id'),
      ('subcontract_variations',          'subcontracts',      'subcontract_id'),
      ('subcontract_performance_notices', 'subcontracts',      'subcontract_id'),
      ('subcontract_back_charges',        'subcontracts',      'subcontract_id'),
      ('contractual_notices',             'contract_register', 'contract_id'),
      ('contract_employer_instructions',  'contract_register', 'contract_id'),
      ('contract_correspondence',         'contract_register', 'contract_id'),
      ('entitlement_register',            'contract_register', 'contract_id')) as v(tbl, parent, fk)
  loop
    execute format('create index if not exists %I on public.%I (project_id)', r.tbl || '_project_id_idx', r.tbl);
    execute format('drop trigger if exists %I on public.%I', 'trg_' || r.tbl || '_project', r.tbl);
    execute format('create trigger %I before insert or update of %I, project_id on public.%I for each row '
                   'execute function public.qs_fill_project_from_parent(%L, %L)',
                   'trg_' || r.tbl || '_project', r.fk, r.tbl, r.parent, r.fk);
  end loop;
end $$;

-- ---------------------------------------------------------------------------------------------------------------
-- 2. Permission matrix (02-08-00-41 §3.5, §3.6). Flags: V view, C create, E edit, D delete, S submit,
--    A approve + reject, X export. A row for a single role wins over its group's row.
-- ---------------------------------------------------------------------------------------------------------------
create temp table qs_rbac_target (grp text, module text, action text, flags text, scope text);
insert into qs_rbac_target values
  -- Subcon Mgmt
  ('DIR','subcontract','subcontracts','VCEDSAX','company'), ('L3','subcontract','subcontracts','VCESAX','project'),
  ('QS','subcontract','subcontracts','VCESX','project'), ('FIN','subcontract','subcontracts','VX','company'),
  ('PO','subcontract','subcontracts','VCES','project'), ('ENG','subcontract','subcontracts','V','project'),
  ('SITE','subcontract','subcontracts','V','project'),

  ('DIR','subcontract','subcontract_ipc','VAX','company'), ('L3','subcontract','subcontract_ipc','VAX','project'),
  ('QS','subcontract','subcontract_ipc','VCESX','project'), ('FIN','subcontract','subcontract_ipc','VAX','company'),
  ('PO','subcontract','subcontract_ipc','V','project'), ('ENG','subcontract','subcontract_ipc','V','project'),

  ('DIR','subcontract','subcontract_variations','VAX','company'), ('L3','subcontract','subcontract_variations','VCESA','project'),
  ('QS','subcontract','subcontract_variations','VCESX','project'), ('FIN','subcontract','subcontract_variations','V','company'),
  ('PO','subcontract','subcontract_variations','V','project'), ('ENG','subcontract','subcontract_variations','V','project'),

  ('DIR','subcontract','back_charges','VAX','company'), ('L3','subcontract','back_charges','VCESA','project'),
  ('QS','subcontract','back_charges','VCESX','project'), ('FIN','subcontract','back_charges','V','company'),
  ('PO','subcontract','back_charges','V','project'), ('ENG','subcontract','back_charges','VCS','project'),
  ('SITE','subcontract','back_charges','VCS','project'),

  ('DIR','subcontract','performance_notices','VA','company'), ('L3','subcontract','performance_notices','VCES','project'),
  ('QS','subcontract','performance_notices','VCES','project'), ('PO','subcontract','performance_notices','V','project'),
  ('ENG','subcontract','performance_notices','VCS','project'), ('SITE','subcontract','performance_notices','VCS','project'),

  -- Contract Admin
  ('DIR','contract_admin','contract_register','VCEDX','company'), ('L3','contract_admin','contract_register','VCEX','project'),
  ('QS','contract_admin','contract_register','VCEX','project'), ('FIN','contract_admin','contract_register','VX','company'),
  ('PO','contract_admin','contract_register','V','project'), ('ENG','contract_admin','contract_register','V','project'),

  ('DIR','contract_admin','notices','VAX','company'), ('L3','contract_admin','notices','VCES','project'),
  ('QS','contract_admin','notices','VCES','project'), ('FIN','contract_admin','notices','V','company'),
  ('ENG','contract_admin','notices','V','project'), ('PE','contract_admin','notices','VCS','project'),

  ('DIR','contract_admin','employer_instructions','VX','company'), ('L3','contract_admin','employer_instructions','VCE','project'),
  ('QS','contract_admin','employer_instructions','VCE','project'), ('FIN','contract_admin','employer_instructions','V','company'),
  ('ENG','contract_admin','employer_instructions','V','project'),

  ('DIR','contract_admin','correspondence','VX','company'), ('L3','contract_admin','correspondence','VCE','project'),
  ('QS','contract_admin','correspondence','VCE','project'), ('PO','contract_admin','correspondence','V','project'),
  ('ENG','contract_admin','correspondence','V','project'), ('DC','contract_admin','correspondence','VCE','project'),

  ('DIR','contract_admin','entitlements','VAX','company'), ('L3','contract_admin','entitlements','VCES','project'),
  ('QS','contract_admin','entitlements','VCESX','project'), ('FIN','contract_admin','entitlements','V','company'),
  ('ENG','contract_admin','entitlements','V','project');

create temp table qs_rbac_groups (grp text, role_code text);
insert into qs_rbac_groups values
  ('DIR','L0'), ('DIR','L1'), ('DIR','L2'), ('DIR','PFM'),
  ('FIN','FM'), ('FIN','AC'),
  ('ENG','L4'), ('ENG','L5'), ('ENG','ENG'), ('ENG','PE'), ('ENG','BIM'),
  ('SITE','SS'), ('SITE','HSE'), ('SITE','QA');

insert into public.role_permissions (role_code, module, action, view, can_create, edit, delete, submit, approve, reject,
                                     export, transmit, configure, reassign, scope)
select distinct on (x.role_code, x.module, x.action)
       x.role_code, x.module, x.action,
       x.flags like '%V%', x.flags like '%C%', x.flags like '%E%', x.flags like '%D%', x.flags like '%S%',
       x.flags like '%A%', x.flags like '%A%', x.flags like '%X%', false, false, false, x.scope
from (
  select coalesce(g.role_code, t.grp) as role_code, t.module, t.action, t.flags, t.scope, (g.role_code is null) as single
  from qs_rbac_target t
  left join qs_rbac_groups g on g.grp = t.grp
) x
where exists (select 1 from public.roles r where r.code = x.role_code)
order by x.role_code, x.module, x.action, x.single desc
on conflict (role_code, module, action) do update
  set view = excluded.view, can_create = excluded.can_create, edit = excluded.edit, delete = excluded.delete,
      submit = excluded.submit, approve = excluded.approve, reject = excluded.reject, export = excluded.export,
      scope = excluded.scope;

insert into public.role_permissions (role_code, module, action, view, can_create, edit, delete, submit, approve, reject,
                                     export, transmit, configure, reassign, scope)
select r.code, a.module, a.action, false, false, false, false, false, false, false, false, false, false, false, null
from public.roles r cross join (select distinct module, action from qs_rbac_target) a
on conflict (role_code, module, action) do nothing;

-- ---------------------------------------------------------------------------------------------------------------
-- 3. Policies: "(select company permission) or permission on this row's project".
-- ---------------------------------------------------------------------------------------------------------------
create or replace function pg_temp.qs_mexpr(p_module text, p_spec text) returns text language plpgsql as $$
declare
  v_part text; v_action text; v_field text; v_terms text[] := '{}';
begin
  foreach v_part in array string_to_array(p_spec, '|') loop
    v_action := split_part(v_part, ':', 1);
    foreach v_field in array string_to_array(split_part(v_part, ':', 2), ',') loop
      v_terms := v_terms || format('((select public.qs_has_permission(%L, %L, %L)) or public.qs_has_project_permission(%L, %L, %L, project_id))',
                                   p_module, v_action, v_field, p_module, v_action, v_field);
    end loop;
  end loop;
  return array_to_string(v_terms, ' or ');
end $$;

create temp table qs_rbac_policies (tbl text, module text, action text, del text);
insert into qs_rbac_policies values
  ('subcontracts',                    'subcontract',    'subcontracts',          'delete'),
  ('subcontract_items',               'subcontract',    'subcontracts',          'edit'),
  ('subcontract_ipcs',                'subcontract',    'subcontract_ipc',       'edit'),
  ('subcontract_ipc_items',           'subcontract',    'subcontract_ipc',       'edit'),
  ('subcontract_variations',          'subcontract',    'subcontract_variations','edit'),
  ('subcontract_back_charges',        'subcontract',    'back_charges',          'edit'),
  ('subcontract_performance_notices', 'subcontract',    'performance_notices',   'edit'),
  ('contract_register',               'contract_admin', 'contract_register',     'delete'),
  ('contractual_notices',             'contract_admin', 'notices',               'edit'),
  ('contract_employer_instructions',  'contract_admin', 'employer_instructions', 'edit'),
  ('contract_correspondence',         'contract_admin', 'correspondence',        'edit'),
  ('entitlement_register',            'contract_admin', 'entitlements',          'edit');

do $$
declare
  r record; p record; n int := 0; v_upd text;
begin
  for r in select * from qs_rbac_policies loop
    for p in select policyname from pg_policies where schemaname = 'public' and tablename = r.tbl loop
      execute format('drop policy %I on public.%I', p.policyname, r.tbl);
    end loop;
    execute format('alter table public.%I enable row level security', r.tbl);
    v_upd := pg_temp.qs_mexpr(r.module, r.action || ':edit,submit,approve');
    execute format('create policy %I on public.%I for select to authenticated using (%s)',
                   r.tbl || '_rbac_select', r.tbl, pg_temp.qs_mexpr(r.module, r.action || ':view'));
    execute format('create policy %I on public.%I for insert to authenticated with check (%s)',
                   r.tbl || '_rbac_insert', r.tbl, pg_temp.qs_mexpr(r.module, r.action || ':can_create'));
    execute format('create policy %I on public.%I for update to authenticated using (%s) with check (%s)',
                   r.tbl || '_rbac_update', r.tbl, v_upd, v_upd);
    execute format('create policy %I on public.%I for delete to authenticated using (%s)',
                   r.tbl || '_rbac_delete', r.tbl, pg_temp.qs_mexpr(r.module, r.action || ':' || r.del));
    n := n + 1;
  end loop;
  raise notice 'QS RBAC: policies replaced on % subcontract and contract tables', n;
end $$;

drop table if exists qs_rbac_target, qs_rbac_groups, qs_rbac_policies;
