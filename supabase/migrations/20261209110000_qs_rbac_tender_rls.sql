-- QS RBAC, step 2: permission matrix and row-level security for Tender & Estimate (tender_* tables).
--
-- Spec: docs/02-Modules/02-08-Quantity-Surveying/02-08-00-Module-Wide/02-08-00-41-QS-RBAC-Permission-Matrix.md §3.1, R2.
-- Builds on 20261209100000_qs_rbac_cost_control_rls.sql (qs_has_permission, qs_has_project_permission).
--
-- Adds:
--   * role_permissions for module 'tender' (all 22 actions): the target matrix. Roles not in it keep their rows with
--     every flag off (D5 externals, D6 SYSADMIN, VIEW keeps view on register and returnables only).
--   * qs_tender_project(tender_id), qs_tender_submission_project(submission_id),
--     qs_tender_unit_rate_project(unit_rate_id): the project a tender row belongs to (R2).
--   * tender_register.created_by defaults to the signed-in user. The creator of a tender register row may read and
--     update it even without tender permissions, so quick project create (which registers the tender from the
--     browser) keeps working for every role allowed to create projects.
--   * Replaces every policy on 30 tender tables with permission + project checks.
--
-- Not here: tender_cost_databases / tender_cost_database_items (company library, step "libraries"), and rules R5-R8.

-- ---------------------------------------------------------------------------------------------------------------
-- 1. Project of a tender row
-- ---------------------------------------------------------------------------------------------------------------
create or replace function public.qs_tender_project(p_tender_id uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select project_id from tender_register where id = p_tender_id;
$$;

create or replace function public.qs_tender_submission_project(p_submission_id uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select t.project_id from tender_submissions s join tender_register t on t.id = s.tender_id where s.id = p_submission_id;
$$;

create or replace function public.qs_tender_unit_rate_project(p_unit_rate_id uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select t.project_id from tender_unit_rates u join tender_register t on t.id = u.tender_id where u.id = p_unit_rate_id;
$$;

revoke all on function public.qs_tender_project(uuid) from public;
revoke all on function public.qs_tender_submission_project(uuid) from public;
revoke all on function public.qs_tender_unit_rate_project(uuid) from public;
grant execute on function public.qs_tender_project(uuid) to authenticated, service_role;
grant execute on function public.qs_tender_submission_project(uuid) to authenticated, service_role;
grant execute on function public.qs_tender_unit_rate_project(uuid) to authenticated, service_role;

alter table public.tender_register alter column created_by set default auth.uid();

-- ---------------------------------------------------------------------------------------------------------------
-- 2. Permission matrix (02-08-00-41 §3.1). Flags: V view, C create, E edit, D delete, S submit,
--    A approve + reject, X export.
-- ---------------------------------------------------------------------------------------------------------------
create temp table qs_rbac_actions (agrp text, action text);
insert into qs_rbac_actions values
  ('REG','tender_register'), ('REG','tender_cover'), ('REG','tender_go_no_go'),
  ('LIFE','tender_lifecycle'),
  ('PRICE','tender_boq'), ('PRICE','tender_price_list'), ('PRICE','tender_preliminaries'),
  ('PRICE','tender_provisional_sums'), ('PRICE','tender_dayworks'), ('PRICE','tender_risks'),
  ('PRICE','tender_cost_summary'), ('PRICE','tender_cost_per_m2'), ('PRICE','tender_budget'),
  ('PRICE','tender_exclude_items'),
  ('RET','tender_commercial'), ('RET','tender_technical'), ('RET','tender_returnables'),
  ('RET','tender_workstreams'), ('RET','tender_clarifications'),
  ('SUBQ','tender_sub_quotes'),
  ('BID','tender_bid_summary'), ('BID','tender_bid_approval');

create temp table qs_rbac_target (grp text, agrp text, flags text, scope text);
insert into qs_rbac_target values
  ('DIR','REG','VCEDSAX','company'), ('L3','REG','VCES','project'), ('QS','REG','VCES','project'),
  ('FIN','REG','V','company'), ('PO','REG','VCES','project'), ('ENG','REG','V','project'), ('VIEW','REG','V','company'),

  ('DIR','LIFE','VSAX','company'), ('L3','LIFE','VS','project'), ('QS','LIFE','VS','project'),
  ('FIN','LIFE','V','company'), ('PO','LIFE','V','project'),

  ('DIR','PRICE','VCEDX','company'), ('L3','PRICE','VCEX','project'), ('QS','PRICE','VCEDX','project'),
  ('FIN','PRICE','VX','company'), ('PO','PRICE','VCE','project'), ('ENG','PRICE','V','project'),

  ('DIR','RET','VCED','company'), ('L3','RET','VCE','project'), ('QS','RET','VCE','project'),
  ('FIN','RET','V','company'), ('PO','RET','VCE','project'), ('ENG','RET','VCE','project'),
  ('HSE','RET','VCE','project'), ('QA','RET','VCE','project'), ('VIEW','RET','V','company'),

  ('DIR','SUBQ','VCED','company'), ('L3','SUBQ','VCE','project'), ('QS','SUBQ','VCED','project'),
  ('FIN','SUBQ','V','company'), ('PO','SUBQ','VCE','project'), ('ENG','SUBQ','V','project'),

  ('DIR','BID','VAX','company'), ('L3','BID','VA','project'), ('QS','BID','VCEDA','project'),
  ('FIN','BID','V','company'), ('PO','BID','V','project'), ('ENG','BID','V','project');

create temp table qs_rbac_groups (grp text, role_code text);
insert into qs_rbac_groups values
  ('DIR','L0'), ('DIR','L1'), ('DIR','L2'), ('DIR','PFM'),
  ('FIN','FM'), ('FIN','AC'),
  ('ENG','L4'), ('ENG','L5'), ('ENG','ENG'), ('ENG','PE'), ('ENG','BIM');

update public.role_permissions
   set view = false, can_create = false, edit = false, delete = false, submit = false, approve = false,
       reject = false, export = false, scope = null
 where module = 'tender';

insert into public.role_permissions (role_code, module, action, view, can_create, edit, delete, submit, approve, reject,
                                     export, transmit, configure, reassign, scope)
select coalesce(g.role_code, t.grp), 'tender', a.action,
       t.flags like '%V%', t.flags like '%C%', t.flags like '%E%', t.flags like '%D%', t.flags like '%S%',
       t.flags like '%A%', t.flags like '%A%', t.flags like '%X%', false, false, false, t.scope
from qs_rbac_target t
join qs_rbac_actions a on a.agrp = t.agrp
left join qs_rbac_groups g on g.grp = t.grp
where exists (select 1 from public.roles r where r.code = coalesce(g.role_code, t.grp))
on conflict (role_code, module, action) do update
  set view = excluded.view, can_create = excluded.can_create, edit = excluded.edit, delete = excluded.delete,
      submit = excluded.submit, approve = excluded.approve, reject = excluded.reject, export = excluded.export,
      scope = excluded.scope;

insert into public.role_permissions (role_code, module, action, view, can_create, edit, delete, submit, approve, reject,
                                     export, transmit, configure, reassign, scope)
select r.code, 'tender', a.action, false, false, false, false, false, false, false, false, false, false, false, null
from public.roles r cross join qs_rbac_actions a
on conflict (role_code, module, action) do nothing;

-- ---------------------------------------------------------------------------------------------------------------
-- 3. Policies: "(select company permission) or permission on the tender's project".
-- ---------------------------------------------------------------------------------------------------------------
-- p_spec: "action:field,field|action:field"; p_proj: SQL for the row's project id.
create or replace function pg_temp.qs_texpr(p_spec text, p_proj text) returns text language plpgsql as $$
declare
  v_part text; v_action text; v_field text; v_terms text[] := '{}';
begin
  if p_spec is null then return null; end if;
  foreach v_part in array string_to_array(p_spec, '|') loop
    v_action := split_part(v_part, ':', 1);
    foreach v_field in array string_to_array(split_part(v_part, ':', 2), ',') loop
      v_terms := v_terms || format('((select public.qs_has_permission(%L, %L, %L)) or public.qs_has_project_permission(%L, %L, %L, %s))',
                                   'tender', v_action, v_field, 'tender', v_action, v_field, p_proj);
    end loop;
  end loop;
  return array_to_string(v_terms, ' or ');
end $$;

create temp table qs_rbac_policies (tbl text, proj text, sel text, ins text, upd text, del text);
insert into qs_rbac_policies values
  -- register and lifecycle
  ('tender_register', 'project_id', 'tender_register:view', 'tender_register:can_create',
     'tender_register:edit|tender_lifecycle:submit,approve|tender_go_no_go:approve', 'tender_register:delete'),
  ('tender_invitations', 'public.qs_tender_project(tender_id)', 'tender_register:view', 'tender_register:can_create,edit',
     'tender_register:edit', 'tender_register:edit,delete'),
  ('tender_submissions', 'public.qs_tender_project(tender_id)', 'tender_register:view', 'tender_register:can_create,edit',
     'tender_register:edit', 'tender_register:edit,delete'),
  ('tender_submission_items', 'public.qs_tender_submission_project(submission_id)', 'tender_register:view',
     'tender_register:can_create,edit', 'tender_register:edit', 'tender_register:edit,delete'),
  ('tender_win_loss', 'public.qs_tender_project(tender_id)', 'tender_lifecycle:view', 'tender_lifecycle:submit,approve',
     'tender_lifecycle:submit,approve', 'tender_lifecycle:approve'),
  ('tender_award_records', 'public.qs_tender_project(tender_id)', 'tender_lifecycle:view', 'tender_lifecycle:submit,approve',
     'tender_lifecycle:approve', 'tender_lifecycle:approve'),
  -- clarifications, addenda, queries
  ('tender_clarifications', 'public.qs_tender_project(tender_id)', 'tender_clarifications:view',
     'tender_clarifications:can_create', 'tender_clarifications:edit', 'tender_clarifications:delete'),
  ('tender_addenda', 'public.qs_tender_project(tender_id)', 'tender_clarifications:view',
     'tender_clarifications:can_create', 'tender_clarifications:edit', 'tender_clarifications:delete'),
  ('tender_queries', 'public.qs_tender_project(tender_id)', 'tender_clarifications:view',
     'tender_clarifications:can_create', 'tender_clarifications:edit', 'tender_clarifications:delete'),
  -- pricing
  ('tender_boq_items', 'public.qs_tender_project(tender_id)', 'tender_boq:view', 'tender_boq:can_create',
     'tender_boq:edit', 'tender_boq:delete'),
  ('tender_boq_item_alternates', 'public.qs_tender_project(tender_id)', 'tender_boq:view', 'tender_boq:can_create',
     'tender_boq:edit', 'tender_boq:delete'),
  ('tender_ai_boq_drafts', 'public.qs_tender_project(tender_id)', 'tender_boq:view', 'tender_boq:can_create',
     'tender_boq:edit', 'tender_boq:delete'),
  ('tender_unit_rates', 'public.qs_tender_project(tender_id)', 'tender_boq:view', 'tender_boq:can_create',
     'tender_boq:edit', 'tender_boq:delete'),
  ('tender_unit_rate_lines', 'public.qs_tender_unit_rate_project(unit_rate_id)', 'tender_boq:view', 'tender_boq:can_create',
     'tender_boq:edit', 'tender_boq:delete'),
  ('tender_qs_wbs_template_applications', 'coalesce(project_id, public.qs_tender_project(tender_id))', 'tender_boq:view',
     'tender_boq:can_create', 'tender_boq:edit', 'tender_boq:delete'),
  ('tender_price_list', 'public.qs_tender_project(tender_id)', 'tender_price_list:view', 'tender_price_list:can_create',
     'tender_price_list:edit', 'tender_price_list:delete'),
  ('tender_price_list_items', 'public.qs_tender_project(tender_id)', 'tender_price_list:view', 'tender_price_list:can_create',
     'tender_price_list:edit', 'tender_price_list:delete'),
  ('tender_prelim_settings', 'public.qs_tender_project(tender_id)', 'tender_preliminaries:view',
     'tender_preliminaries:can_create', 'tender_preliminaries:edit', 'tender_preliminaries:delete'),
  ('tender_preliminaries_items', 'public.qs_tender_project(tender_id)', 'tender_preliminaries:view',
     'tender_preliminaries:can_create', 'tender_preliminaries:edit', 'tender_preliminaries:delete'),
  ('tender_provisional_sums', 'public.qs_tender_project(tender_id)', 'tender_provisional_sums:view',
     'tender_provisional_sums:can_create', 'tender_provisional_sums:edit', 'tender_provisional_sums:delete'),
  ('tender_dayworks', 'public.qs_tender_project(tender_id)', 'tender_dayworks:view', 'tender_dayworks:can_create',
     'tender_dayworks:edit', 'tender_dayworks:delete'),
  ('tender_risk_items', 'public.qs_tender_project(tender_id)', 'tender_risks:view', 'tender_risks:can_create',
     'tender_risks:edit', 'tender_risks:delete'),
  ('tender_exclude_items', 'public.qs_tender_project(tender_id)', 'tender_exclude_items:view',
     'tender_exclude_items:can_create', 'tender_exclude_items:edit', 'tender_exclude_items:delete'),
  ('tender_sub_quotes', 'public.qs_tender_project(tender_id)', 'tender_sub_quotes:view', 'tender_sub_quotes:can_create',
     'tender_sub_quotes:edit', 'tender_sub_quotes:delete'),
  -- returnables
  ('tender_commercial_items', 'public.qs_tender_project(tender_id)', 'tender_commercial:view',
     'tender_commercial:can_create', 'tender_commercial:edit', 'tender_commercial:delete'),
  ('tender_technical_items', 'public.qs_tender_project(tender_id)', 'tender_technical:view',
     'tender_technical:can_create', 'tender_technical:edit', 'tender_technical:delete'),
  ('tender_returnables', 'public.qs_tender_project(tender_id)', 'tender_returnables:view',
     'tender_returnables:can_create', 'tender_returnables:edit', 'tender_returnables:delete'),
  ('tender_workstreams', 'public.qs_tender_project(tender_id)', 'tender_workstreams:view',
     'tender_workstreams:can_create', 'tender_workstreams:edit', 'tender_workstreams:delete'),
  -- bid summary and approval
  ('tender_bid_summaries', 'public.qs_tender_project(tender_id)', 'tender_bid_summary:view',
     'tender_bid_summary:can_create', 'tender_bid_summary:edit,approve', 'tender_bid_summary:delete'),
  ('tender_bid_approvals', 'public.qs_tender_project(tender_id)', 'tender_bid_approval:view',
     'tender_bid_approval:approve|tender_bid_summary:edit', 'tender_bid_approval:approve',
     'tender_bid_summary:edit,delete');

do $$
declare
  r record; p record; n int := 0; v_sel text; v_ins text; v_upd text;
begin
  for r in select * from qs_rbac_policies loop
    for p in select policyname from pg_policies where schemaname = 'public' and tablename = r.tbl loop
      execute format('drop policy %I on public.%I', p.policyname, r.tbl);
    end loop;
    execute format('alter table public.%I enable row level security', r.tbl);

    v_sel := pg_temp.qs_texpr(r.sel, r.proj);
    v_ins := pg_temp.qs_texpr(r.ins, r.proj);
    v_upd := pg_temp.qs_texpr(r.upd, r.proj);
    -- R2: the creator of a tender register row reads and updates it (quick project create registers the tender)
    if r.tbl = 'tender_register' then
      v_sel := v_sel || ' or created_by = auth.uid()';
      v_ins := v_ins || ' or created_by = auth.uid()';
      v_upd := v_upd || ' or created_by = auth.uid()';
    end if;

    execute format('create policy %I on public.%I for select to authenticated using (%s)', r.tbl || '_rbac_select', r.tbl, v_sel);
    execute format('create policy %I on public.%I for insert to authenticated with check (%s)', r.tbl || '_rbac_insert', r.tbl, v_ins);
    execute format('create policy %I on public.%I for update to authenticated using (%s) with check (%s)',
                   r.tbl || '_rbac_update', r.tbl, v_upd, v_upd);
    execute format('create policy %I on public.%I for delete to authenticated using (%s)',
                   r.tbl || '_rbac_delete', r.tbl, pg_temp.qs_texpr(r.del, r.proj));
    n := n + 1;
  end loop;
  raise notice 'QS RBAC: policies replaced on % tender tables', n;
end $$;

drop table if exists qs_rbac_actions, qs_rbac_target, qs_rbac_groups, qs_rbac_policies;
