-- QS RBAC, step 1: permission codes and row-level security for Cost Control (BOQ, budget, costs, contingency,
-- claims / IPC, retention, advance recovery, variation orders, currency, QS audit log, QS notifications).
--
-- Spec: docs/02-Modules/02-08-Quantity-Surveying/02-08-00-Module-Wide/02-08-00-41-QS-RBAC-Permission-Matrix.md (R1,
-- owner decisions D1-D8 accepted 2026-12-09).
--
-- Adds:
--   * role_permissions for module 'qs': the target matrix (§3.4) for boq, costs, cost_per_m2, cost_per_m2_internal,
--     claims, retention, variation_orders, plus new actions budget_revisions, contingency, retention_override,
--     currency, audit. Roles not in the matrix keep their rows with every flag off (D5 externals, D6 SYSADMIN / VIEW).
--   * qs_has_permission(module, action, field): a valid company-scope role assignment grants it. Unlike
--     has_permission() there is no administrator bypass (D6: SYSADMIN sees no commercial data).
--   * qs_has_project_permission(module, action, field, project): a valid project-scope assignment on that project.
--     Policies use "(select company) or project", the same shape as WP5 (20261205123000).
--   * qs_can(project, module, action, field): both together, for RPCs and the app.
--   * project_id on qs_claim_items, qs_claim_approvals, qs_vo_items, qs_vo_approvals (D1), filled from the parent.
--   * project_id on qs_audit_log, filled from the audited row.
--   * Replaces every policy on the Cost Control tables with permission + project checks.
--
-- Not in this step (later migrations, see the matrix §5): state locks (R5), approver <> submitter (R6), ledgers
-- written only by RPCs (R7: certify still inserts retention / advance rows from the app), no delete after submit (R8),
-- and the tender, subcontract, contract admin, library and QTO tables.
--
-- Everyone holds company-scope assignments today, so nobody loses access by scope; access changes only where the
-- matrix changes a role's flags.

-- ---------------------------------------------------------------------------------------------------------------
-- 1. Permission functions
-- ---------------------------------------------------------------------------------------------------------------
create or replace function public.qs_has_permission(p_module text, p_action text, p_field text default 'view')
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1
    from role_assignments ra
    join role_permissions rp on rp.role_code = ra.role_code
    where ra.user_id = auth.uid()
      and ra.scope_type = 'company'
      and ra.valid_from <= dcos_today()
      and (ra.valid_to is null or ra.valid_to >= dcos_today()) and ra.revoked_at is null
      and rp.module = p_module and rp.action = p_action
      and role_permission_field(rp, p_field)
  );
$$;

create or replace function public.qs_has_project_permission(p_module text, p_action text, p_field text, p_project_id uuid)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select p_project_id is not null and exists (
    select 1
    from role_assignments ra
    join role_permissions rp on rp.role_code = ra.role_code
    where ra.user_id = auth.uid()
      and ra.scope_type = 'project' and ra.project_id = p_project_id
      and ra.valid_from <= dcos_today()
      and (ra.valid_to is null or ra.valid_to >= dcos_today()) and ra.revoked_at is null
      and rp.module = p_module and rp.action = p_action
      and role_permission_field(rp, p_field)
  );
$$;

create or replace function public.qs_can(p_project_id uuid, p_module text, p_action text, p_field text default 'view')
returns boolean
language sql stable security definer
set search_path = public
as $$
  select qs_has_permission(p_module, p_action, p_field)
      or qs_has_project_permission(p_module, p_action, p_field, p_project_id);
$$;

comment on function public.qs_has_permission(text, text, text) is
  'QS RBAC (02-08-00-41): company-scope permission without the administrator bypass of has_permission().';
comment on function public.qs_has_project_permission(text, text, text, uuid) is
  'QS RBAC (02-08-00-41): permission from a project-scope role assignment on this project.';
comment on function public.qs_can(uuid, text, text, text) is
  'QS RBAC (02-08-00-41): company permission or permission on this project. For RPCs and the app.';

revoke all on function public.qs_has_permission(text, text, text) from public;
revoke all on function public.qs_has_project_permission(text, text, text, uuid) from public;
revoke all on function public.qs_can(uuid, text, text, text) from public;
grant execute on function public.qs_has_permission(text, text, text) to authenticated, service_role;
grant execute on function public.qs_has_project_permission(text, text, text, uuid) to authenticated, service_role;
grant execute on function public.qs_can(uuid, text, text, text) to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------------------------
-- 2. Permission matrix (02-08-00-41 §3.4). Flags: V view, C create, E edit, D delete, S submit,
--    A approve + reject, X export.
-- ---------------------------------------------------------------------------------------------------------------
create temp table qs_rbac_target (grp text, action text, flags text, scope text);
insert into qs_rbac_target values
  ('DIR','boq','VCEDSAX','company'), ('L3','boq','VCESAX','project'), ('QS','boq','VCEDSX','project'),
  ('FIN','boq','VX','company'), ('PO','boq','V','company'), ('ENG','boq','V','project'),

  ('DIR','budget_revisions','VAX','company'), ('L3','budget_revisions','VCSA','project'),
  ('QS','budget_revisions','VCSX','project'), ('FIN','budget_revisions','VX','company'),
  ('ENG','budget_revisions','V','project'),

  ('DIR','costs','VCEDSAX','company'), ('L3','costs','VCESAX','project'), ('QS','costs','VCEDSX','project'),
  ('FIN','costs','VCESAX','company'), ('PO','costs','VC','project'), ('ENG','costs','VC','project'),

  ('DIR','contingency','VAX','company'), ('L3','contingency','VSA','project'),
  ('QS','contingency','VCSX','project'), ('FIN','contingency','VX','company'),

  ('DIR','cost_per_m2','VX','company'), ('L3','cost_per_m2','VX','project'), ('QS','cost_per_m2','VX','project'),
  ('FIN','cost_per_m2','VX','company'), ('ENG','cost_per_m2','V','project'),

  ('DIR','cost_per_m2_internal','VX','company'), ('QS','cost_per_m2_internal','VX','project'),
  ('FM','cost_per_m2_internal','VX','company'),

  ('DIR','claims','VCEDSAX','company'), ('L3','claims','VCESAX','project'), ('QS','claims','VCESAX','project'),
  ('FIN','claims','VAX','company'), ('ENG','claims','V','project'),

  ('DIR','retention','VAX','company'), ('L3','retention','VSX','project'), ('QS','retention','VCSX','project'),
  ('FIN','retention','VAX','company'), ('ENG','retention','V','project'),

  ('DIR','retention_override','A','company'), ('QS','retention_override','A','project'),

  ('DIR','variation_orders','VCEDSAX','company'), ('L3','variation_orders','VCESAX','project'),
  ('QS','variation_orders','VCEDSAX','project'), ('FIN','variation_orders','VX','company'),
  ('ENG','variation_orders','V','project'),

  ('DIR','currency','VCE','company'), ('L3','currency','V','project'), ('QS','currency','VCE','project'),
  ('FIN','currency','VCE','company'),

  ('DIR','audit','VX','company'), ('L3','audit','V','project'), ('QS','audit','VX','project'),
  ('FIN','audit','VX','company'), ('EXT-AUD','audit','V','company');

create temp table qs_rbac_groups (grp text, role_code text);
insert into qs_rbac_groups values
  ('DIR','L0'), ('DIR','L1'), ('DIR','L2'), ('DIR','PFM'),
  ('FIN','FM'), ('FIN','AC'),
  ('ENG','L4'), ('ENG','L5'), ('ENG','ENG'), ('ENG','PE'), ('ENG','BIM');

-- Every role keeps a row for every QS Cost Control action, with all flags off unless the matrix grants them.
update public.role_permissions
   set view = false, can_create = false, edit = false, delete = false, submit = false, approve = false,
       reject = false, export = false, scope = null
 where module = 'qs'
   and action in (select distinct action from qs_rbac_target);

insert into public.role_permissions (role_code, module, action, view, can_create, edit, delete, submit, approve, reject,
                                     export, transmit, configure, reassign, scope)
select coalesce(g.role_code, t.grp), 'qs', t.action,
       t.flags like '%V%', t.flags like '%C%', t.flags like '%E%', t.flags like '%D%', t.flags like '%S%',
       t.flags like '%A%', t.flags like '%A%', t.flags like '%X%', false, false, false, t.scope
from qs_rbac_target t
left join qs_rbac_groups g on g.grp = t.grp
where exists (select 1 from public.roles r where r.code = coalesce(g.role_code, t.grp))
on conflict (role_code, module, action) do update
  set view = excluded.view, can_create = excluded.can_create, edit = excluded.edit, delete = excluded.delete,
      submit = excluded.submit, approve = excluded.approve, reject = excluded.reject, export = excluded.export,
      scope = excluded.scope;

-- Roles with no grant on a new action still get an all-off row, so the role settings screen lists them.
insert into public.role_permissions (role_code, module, action, view, can_create, edit, delete, submit, approve, reject,
                                     export, transmit, configure, reassign, scope)
select r.code, 'qs', a.action, false, false, false, false, false, false, false, false, false, false, false, null
from public.roles r
cross join (select distinct action from qs_rbac_target) a
on conflict (role_code, module, action) do nothing;

-- ---------------------------------------------------------------------------------------------------------------
-- 3. project_id on child tables (D1) and on the QS audit log
-- ---------------------------------------------------------------------------------------------------------------
alter table public.qs_claim_items     add column if not exists project_id uuid references public.projects(id);
alter table public.qs_claim_approvals add column if not exists project_id uuid references public.projects(id);
alter table public.qs_vo_items        add column if not exists project_id uuid references public.projects(id);
alter table public.qs_vo_approvals    add column if not exists project_id uuid references public.projects(id);
alter table public.qs_audit_log       add column if not exists project_id uuid;

update public.qs_claim_items c     set project_id = p.project_id from public.qs_progress_claims p
 where p.id = c.claim_id and c.project_id is distinct from p.project_id;
update public.qs_claim_approvals c set project_id = p.project_id from public.qs_progress_claims p
 where p.id = c.claim_id and c.project_id is distinct from p.project_id;
update public.qs_vo_items v        set project_id = p.project_id from public.qs_variation_orders p
 where p.id = v.vo_id and v.project_id is distinct from p.project_id;
update public.qs_vo_approvals v    set project_id = p.project_id from public.qs_variation_orders p
 where p.id = v.vo_id and v.project_id is distinct from p.project_id;
update public.qs_audit_log
   set project_id = nullif(coalesce(new_data ->> 'project_id', old_data ->> 'project_id'), '')::uuid
 where project_id is null and coalesce(new_data ->> 'project_id', old_data ->> 'project_id') is not null;

create index if not exists qs_claim_items_project_id_idx     on public.qs_claim_items (project_id);
create index if not exists qs_claim_approvals_project_id_idx on public.qs_claim_approvals (project_id);
create index if not exists qs_vo_items_project_id_idx        on public.qs_vo_items (project_id);
create index if not exists qs_vo_approvals_project_id_idx    on public.qs_vo_approvals (project_id);
create index if not exists qs_audit_log_project_id_idx       on public.qs_audit_log (project_id);

-- Fills project_id from the parent row. TG_ARGV[0] = parent table, TG_ARGV[1] = foreign key column.
create or replace function public.qs_fill_project_from_parent()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  v_parent uuid := (to_jsonb(new) ->> tg_argv[1])::uuid;
begin
  if v_parent is not null then
    execute format('select project_id from public.%I where id = $1', tg_argv[0]) into new.project_id using v_parent;
  end if;
  return new;
end $$;

drop trigger if exists trg_qs_claim_items_project on public.qs_claim_items;
create trigger trg_qs_claim_items_project before insert or update of claim_id, project_id on public.qs_claim_items
  for each row execute function public.qs_fill_project_from_parent('qs_progress_claims', 'claim_id');
drop trigger if exists trg_qs_claim_approvals_project on public.qs_claim_approvals;
create trigger trg_qs_claim_approvals_project before insert or update of claim_id, project_id on public.qs_claim_approvals
  for each row execute function public.qs_fill_project_from_parent('qs_progress_claims', 'claim_id');
drop trigger if exists trg_qs_vo_items_project on public.qs_vo_items;
create trigger trg_qs_vo_items_project before insert or update of vo_id, project_id on public.qs_vo_items
  for each row execute function public.qs_fill_project_from_parent('qs_variation_orders', 'vo_id');
drop trigger if exists trg_qs_vo_approvals_project on public.qs_vo_approvals;
create trigger trg_qs_vo_approvals_project before insert or update of vo_id, project_id on public.qs_vo_approvals
  for each row execute function public.qs_fill_project_from_parent('qs_variation_orders', 'vo_id');

create or replace function public.qs_audit_log_fill_project()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.project_id is null then
    new.project_id := nullif(coalesce(new.new_data ->> 'project_id', new.old_data ->> 'project_id'), '')::uuid;
  end if;
  return new;
end $$;

drop trigger if exists trg_qs_audit_log_project on public.qs_audit_log;
create trigger trg_qs_audit_log_project before insert on public.qs_audit_log
  for each row execute function public.qs_audit_log_fill_project();

-- ---------------------------------------------------------------------------------------------------------------
-- 4. Policies. Each check is "(select company permission) or permission on this row's project".
-- ---------------------------------------------------------------------------------------------------------------
-- "boq:view,edit" -> one OR term per field; several specs separated by '|'.
create or replace function pg_temp.qs_expr(p_spec text) returns text language plpgsql as $$
declare
  v_part text; v_action text; v_field text; v_terms text[] := '{}';
begin
  if p_spec is null then return null; end if;
  foreach v_part in array string_to_array(p_spec, '|') loop
    v_action := split_part(v_part, ':', 1);
    foreach v_field in array string_to_array(split_part(v_part, ':', 2), ',') loop
      v_terms := v_terms || format('((select public.qs_has_permission(%L, %L, %L)) or public.qs_has_project_permission(%L, %L, %L, project_id))',
                                   'qs', v_action, v_field, 'qs', v_action, v_field);
    end loop;
  end loop;
  return array_to_string(v_terms, ' or ');
end $$;

create temp table qs_rbac_policies (tbl text, sel text, ins text, upd text, del text);
insert into qs_rbac_policies values
  ('qs_boq',                     'boq:view', 'boq:can_create', 'boq:edit,approve', 'boq:delete'),
  ('qs_boq_sections',            'boq:view', 'boq:can_create', 'boq:edit,approve', 'boq:delete'),
  ('qs_boq_items',               'boq:view', 'boq:can_create', 'boq:edit,approve', 'boq:delete'),
  ('qs_budget_revisions',        'budget_revisions:view', 'budget_revisions:can_create',
                                 'budget_revisions:edit,submit,approve', 'budget_revisions:delete'),
  ('qs_cost_transactions',       'costs:view', 'costs:can_create', 'costs:edit,submit,approve', 'costs:delete'),
  ('qs_cost_baseline',           'costs:view', 'costs:can_create', 'costs:edit,submit,approve', 'costs:delete'),
  ('qs_contingency_drawdowns',   'contingency:view', 'contingency:can_create', 'contingency:edit,submit,approve',
                                 'contingency:delete'),
  ('qs_progress_claims',         'claims:view', 'claims:can_create', 'claims:edit,submit,approve', 'claims:delete'),
  ('qs_claim_items',             'claims:view', 'claims:can_create', 'claims:edit,submit,approve', 'claims:delete'),
  ('qs_claim_approvals',         'claims:view', 'claims:edit,submit,approve', 'claims:submit,approve', 'claims:edit,delete'),
  ('qs_advance_recovery_ledger', 'claims:view', 'claims:can_create,approve', 'claims:edit', 'claims:delete'),
  ('qs_retention_ledger',        'retention:view', 'retention:can_create|claims:approve',
                                 'retention:submit,approve|retention_override:approve', null),
  ('qs_variation_orders',        'variation_orders:view', 'variation_orders:can_create',
                                 'variation_orders:edit,submit,approve', 'variation_orders:delete'),
  ('qs_vo_items',                'variation_orders:view', 'variation_orders:can_create',
                                 'variation_orders:edit,submit,approve', 'variation_orders:delete'),
  ('qs_vo_approvals',            'variation_orders:view', 'variation_orders:edit,submit,approve',
                                 'variation_orders:submit,approve', 'variation_orders:edit,delete'),
  ('qs_exchange_rates',          'currency:view|boq:view|claims:view|costs:view', 'currency:can_create',
                                 'currency:edit', 'currency:edit'),
  ('qs_project_currency',        'currency:view|boq:view|claims:view|costs:view', 'currency:can_create',
                                 'currency:edit', 'currency:edit'),
  ('qs_audit_log',               'audit:view', null, null, null);

do $$
declare
  r record; p record; n int := 0;
begin
  for r in select * from qs_rbac_policies loop
    for p in select policyname from pg_policies where schemaname = 'public' and tablename = r.tbl loop
      execute format('drop policy %I on public.%I', p.policyname, r.tbl);
    end loop;
    execute format('alter table public.%I enable row level security', r.tbl);

    if r.sel is not null then
      execute format('create policy %I on public.%I for select to authenticated using (%s)',
                     r.tbl || '_rbac_select', r.tbl, pg_temp.qs_expr(r.sel));
    end if;
    if r.ins is not null then
      execute format('create policy %I on public.%I for insert to authenticated with check (%s)',
                     r.tbl || '_rbac_insert', r.tbl, pg_temp.qs_expr(r.ins));
    end if;
    if r.upd is not null then
      execute format('create policy %I on public.%I for update to authenticated using (%s) with check (%s)',
                     r.tbl || '_rbac_update', r.tbl, pg_temp.qs_expr(r.upd), pg_temp.qs_expr(r.upd));
    end if;
    if r.del is not null then
      execute format('create policy %I on public.%I for delete to authenticated using (%s)',
                     r.tbl || '_rbac_delete', r.tbl, pg_temp.qs_expr(r.del));
    end if;
    n := n + 1;
  end loop;
  raise notice 'QS RBAC: policies replaced on % Cost Control tables', n;
end $$;

-- QS notifications are written by the SECURITY DEFINER claim trigger only; users read and mark their own.
drop policy if exists qs_notif_insert on public.qs_notifications;

drop table if exists qs_rbac_target, qs_rbac_groups, qs_rbac_policies;
