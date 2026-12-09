-- QS RBAC, step 6: the QTO leftovers.
--
-- Spec: docs/02-Modules/02-08-Quantity-Surveying/02-08-00-Module-Wide/02-08-00-41-QS-RBAC-Permission-Matrix.md §3.7,
-- R1 to R4, D5, D6. Builds on 20261027131623_qs_qto_rls.sql (QTO permission codes and most QTO policies) and
-- 20261209100000 (qs_has_project_permission, qs_tender_project).
--
-- 1. Nineteen QTO policies let any signed-in user read or write (qual / with check = true):
--      qto_assumptions (4), qto_clarifications (4), qto_packages (4), qto_reviews (3), qto_revisions (2),
--      qto_audit_log (2).
--    They are replaced with permission checks.
-- 2. qto_document_register, qto_drawing_register and qto_drawing_revisions only checked the company (tenant_id).
--    They keep that check and now also need qto_documents / qto_drawings permission.
-- 3. D5 / D6: EXT-CLT, EXT-CON, EXT-SUB, SYSADMIN and VIEW keep their qto rows with every flag off.
--
-- QTO convention kept: has_permission() (company scope; administrators keep their configuration bypass, as in the
-- rest of QTO). Tender-keyed rows also accept a project-scope role assignment on the tender's project (R1 / R2), via
-- qto_can(tender_id, ...).
--
--   assumptions, clarifications   read qto_register view; write qto_workspace edit (delete follows edit)
--   packages                       read qto_register view; write qto_sessions create / edit / delete
--   reviews, revisions             read qto_register view; insert qto_workspace edit; no update or delete (history)
--   audit log                      read qto_register view; insert only as yourself (changed_by defaults to you)
--                                  until R7 moves app-written audit rows into the database
--   document register              qto_documents view / can_create / edit / delete
--   drawing register, revisions    qto_drawings view / can_create / edit / delete

-- ── Helper ───────────────────────────────────────────────────────────────────────────────────────────────────────

create or replace function public.qto_can(p_tender_id uuid, p_module text, p_action text, p_field text default 'view')
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select has_permission(p_module, p_action, p_field)
      or qs_has_project_permission(p_module, p_action, p_field, qs_tender_project(p_tender_id));
$$;

revoke all on function public.qto_can(uuid, text, text, text) from public, anon;
grant execute on function public.qto_can(uuid, text, text, text) to authenticated, service_role;

create or replace function public.qto_item_tender(p_item_id uuid)
returns uuid
language sql
stable
security definer
set search_path to 'public'
as $$
  select tender_id from qto_items where id = p_item_id;
$$;

revoke all on function public.qto_item_tender(uuid) from public, anon;
grant execute on function public.qto_item_tender(uuid) to authenticated, service_role;

create or replace function public.qto_drawing_tender(p_drawing_id uuid)
returns uuid
language sql
stable
security definer
set search_path to 'public'
as $$
  select tender_id from qto_drawing_register where id = p_drawing_id;
$$;

revoke all on function public.qto_drawing_tender(uuid) from public, anon;
grant execute on function public.qto_drawing_tender(uuid) to authenticated, service_role;

-- ── D5 / D6: externals, SYSADMIN and VIEW lose QTO access ───────────────────────────────────────────────────────

update public.role_permissions
set view = false, can_create = false, edit = false, delete = false, submit = false,
    approve = false, reject = false, export = false
where module = 'qto' and role_code in ('EXT-CLT', 'EXT-CON', 'EXT-SUB', 'SYSADMIN', 'VIEW');

-- ── Assumptions and clarifications (tender_id) ───────────────────────────────────────────────────────────────────

drop policy if exists qto_assume_select on public.qto_assumptions;
drop policy if exists qto_assume_insert on public.qto_assumptions;
drop policy if exists qto_assume_update on public.qto_assumptions;
drop policy if exists qto_assume_delete on public.qto_assumptions;

create policy qto_assume_select on public.qto_assumptions for select to authenticated
  using (qto_can(tender_id, 'qto', 'qto_register', 'view'));
create policy qto_assume_insert on public.qto_assumptions for insert to authenticated
  with check (qto_can(tender_id, 'qto', 'qto_workspace', 'edit'));
create policy qto_assume_update on public.qto_assumptions for update to authenticated
  using (qto_can(tender_id, 'qto', 'qto_workspace', 'edit'))
  with check (qto_can(tender_id, 'qto', 'qto_workspace', 'edit'));
create policy qto_assume_delete on public.qto_assumptions for delete to authenticated
  using (qto_can(tender_id, 'qto', 'qto_workspace', 'edit'));

drop policy if exists qto_clar_select on public.qto_clarifications;
drop policy if exists qto_clar_insert on public.qto_clarifications;
drop policy if exists qto_clar_update on public.qto_clarifications;
drop policy if exists qto_clar_delete on public.qto_clarifications;

create policy qto_clar_select on public.qto_clarifications for select to authenticated
  using (qto_can(tender_id, 'qto', 'qto_register', 'view'));
create policy qto_clar_insert on public.qto_clarifications for insert to authenticated
  with check (qto_can(tender_id, 'qto', 'qto_workspace', 'edit'));
create policy qto_clar_update on public.qto_clarifications for update to authenticated
  using (qto_can(tender_id, 'qto', 'qto_workspace', 'edit'))
  with check (qto_can(tender_id, 'qto', 'qto_workspace', 'edit'));
create policy qto_clar_delete on public.qto_clarifications for delete to authenticated
  using (qto_can(tender_id, 'qto', 'qto_workspace', 'edit'));

-- ── Packages (tender_id) ─────────────────────────────────────────────────────────────────────────────────────────

drop policy if exists qto_pkg_select on public.qto_packages;
drop policy if exists qto_pkg_insert on public.qto_packages;
drop policy if exists qto_pkg_update on public.qto_packages;
drop policy if exists qto_pkg_delete on public.qto_packages;

create policy qto_pkg_select on public.qto_packages for select to authenticated
  using (qto_can(tender_id, 'qto', 'qto_register', 'view'));
create policy qto_pkg_insert on public.qto_packages for insert to authenticated
  with check (qto_can(tender_id, 'qto', 'qto_sessions', 'can_create'));
create policy qto_pkg_update on public.qto_packages for update to authenticated
  using (qto_can(tender_id, 'qto', 'qto_sessions', 'edit'))
  with check (qto_can(tender_id, 'qto', 'qto_sessions', 'edit'));
create policy qto_pkg_delete on public.qto_packages for delete to authenticated
  using (qto_can(tender_id, 'qto', 'qto_sessions', 'delete'));

-- ── Reviews and revisions (qto_item_id): history, insert only ──────────────────────────────────────────────────

drop policy if exists qto_review_select on public.qto_reviews;
drop policy if exists qto_review_insert on public.qto_reviews;
drop policy if exists qto_review_update on public.qto_reviews;

create policy qto_review_select on public.qto_reviews for select to authenticated
  using (qto_item_tenant_ok(qto_item_id) and qto_can(qto_item_tender(qto_item_id), 'qto', 'qto_register', 'view'));
create policy qto_review_insert on public.qto_reviews for insert to authenticated
  with check (qto_item_tenant_ok(qto_item_id)
              and (reviewer_id is null or reviewer_id = auth.uid())
              and qto_can(qto_item_tender(qto_item_id), 'qto', 'qto_workspace', 'edit'));

drop policy if exists qto_revhist_select on public.qto_revisions;
drop policy if exists qto_revhist_insert on public.qto_revisions;

create policy qto_revhist_select on public.qto_revisions for select to authenticated
  using (qto_item_tenant_ok(qto_item_id) and qto_can(qto_item_tender(qto_item_id), 'qto', 'qto_register', 'view'));
create policy qto_revhist_insert on public.qto_revisions for insert to authenticated
  with check (qto_item_tenant_ok(qto_item_id)
              and (created_by is null or created_by = auth.uid())
              and qto_can(qto_item_tender(qto_item_id), 'qto', 'qto_workspace', 'edit'));

-- ── Audit log: read with QTO view; app rows written only as yourself (R7 later) ──────────────────────────────────

alter table public.qto_audit_log alter column changed_by set default auth.uid();

drop policy if exists qto_audit_select on public.qto_audit_log;
drop policy if exists qto_audit_insert on public.qto_audit_log;

create policy qto_audit_select on public.qto_audit_log for select to authenticated
  using ((select has_permission('qto', 'qto_register', 'view')));
create policy qto_audit_insert on public.qto_audit_log for insert to authenticated
  with check (changed_by = auth.uid() and (select has_permission('qto', 'qto_register', 'view')));

-- ── Document register, drawing register, drawing revisions: company AND permission ─────────────────────────────

drop policy if exists qto_doc_select on public.qto_document_register;
drop policy if exists qto_doc_insert on public.qto_document_register;
drop policy if exists qto_doc_update on public.qto_document_register;
drop policy if exists qto_doc_delete on public.qto_document_register;

create policy qto_doc_select on public.qto_document_register for select to authenticated
  using (qto_tenant_ok(tenant_id) and qto_can(tender_id, 'qto', 'qto_documents', 'view'));
create policy qto_doc_insert on public.qto_document_register for insert to authenticated
  with check (qto_tenant_ok(tenant_id) and qto_can(tender_id, 'qto', 'qto_documents', 'can_create'));
create policy qto_doc_update on public.qto_document_register for update to authenticated
  using (qto_tenant_ok(tenant_id) and qto_can(tender_id, 'qto', 'qto_documents', 'edit'))
  with check (qto_tenant_ok(tenant_id) and qto_can(tender_id, 'qto', 'qto_documents', 'edit'));
create policy qto_doc_delete on public.qto_document_register for delete to authenticated
  using (qto_tenant_ok(tenant_id) and qto_can(tender_id, 'qto', 'qto_documents', 'delete'));

drop policy if exists qto_draw_select on public.qto_drawing_register;
drop policy if exists qto_draw_insert on public.qto_drawing_register;
drop policy if exists qto_draw_update on public.qto_drawing_register;
drop policy if exists qto_draw_delete on public.qto_drawing_register;

create policy qto_draw_select on public.qto_drawing_register for select to authenticated
  using (qto_tenant_ok(tenant_id) and qto_can(tender_id, 'qto', 'qto_drawings', 'view'));
create policy qto_draw_insert on public.qto_drawing_register for insert to authenticated
  with check (qto_tenant_ok(tenant_id) and qto_can(tender_id, 'qto', 'qto_drawings', 'can_create'));
create policy qto_draw_update on public.qto_drawing_register for update to authenticated
  using (qto_tenant_ok(tenant_id) and qto_can(tender_id, 'qto', 'qto_drawings', 'edit'))
  with check (qto_tenant_ok(tenant_id) and qto_can(tender_id, 'qto', 'qto_drawings', 'edit'));
create policy qto_draw_delete on public.qto_drawing_register for delete to authenticated
  using (qto_tenant_ok(tenant_id) and qto_can(tender_id, 'qto', 'qto_drawings', 'delete'));

drop policy if exists qto_rev_select on public.qto_drawing_revisions;
drop policy if exists qto_rev_insert on public.qto_drawing_revisions;
drop policy if exists qto_rev_update on public.qto_drawing_revisions;
drop policy if exists qto_rev_delete on public.qto_drawing_revisions;

create policy qto_rev_select on public.qto_drawing_revisions for select to authenticated
  using (qto_tenant_ok(tenant_id) and qto_can(qto_drawing_tender(drawing_id), 'qto', 'qto_drawings', 'view'));
create policy qto_rev_insert on public.qto_drawing_revisions for insert to authenticated
  with check (qto_tenant_ok(tenant_id) and qto_can(qto_drawing_tender(drawing_id), 'qto', 'qto_drawings', 'can_create'));
create policy qto_rev_update on public.qto_drawing_revisions for update to authenticated
  using (qto_tenant_ok(tenant_id) and qto_can(qto_drawing_tender(drawing_id), 'qto', 'qto_drawings', 'edit'))
  with check (qto_tenant_ok(tenant_id) and qto_can(qto_drawing_tender(drawing_id), 'qto', 'qto_drawings', 'edit'));
create policy qto_rev_delete on public.qto_drawing_revisions for delete to authenticated
  using (qto_tenant_ok(tenant_id) and qto_can(qto_drawing_tender(drawing_id), 'qto', 'qto_drawings', 'delete'));
