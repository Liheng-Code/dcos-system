-- Promote the SYSADMIN (System Administrator) RBAC role to full Employee Master edit.
--
-- Why: Employee Master writes are gated in two layers, and neither honoured SYSADMIN:
--   1. public.is_hr() / public.is_hr_admin() only accepted profiles.role / user_roles in
--      ('admin','HR_Manager'). public.is_admin() already accepts a company-scoped SYSADMIN
--      role_assignment, so the two helpers disagreed.
--   2. employee_documents / employee_certifications / employee_master_history / *_checklist_* /
--      employee_master_lists / employee_project_assignments / employee_wbs_assignments checked
--      user_roles.role_code directly, so SYSADMIN was invisible even after (1).
--
-- Fix: make is_hr()/is_hr_admin() inherit is_admin() (which includes SYSADMIN), then repoint the
-- raw user_roles checks at is_hr(). This keeps admin / HR_Manager authority and adds SYSADMIN.
-- The project_manager branch of the assignment policies is preserved.
--
-- Additive/idempotent. Local stack only (never apply to production from here).

begin;

-- ── 1. Helpers ───────────────────────────────────────────────────────────────
create or replace function public.is_hr(uid uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = uid and p.role in ('admin', 'HR_Manager')
  )
  or exists (
    select 1 from public.user_roles ur
    where ur.user_id = uid and ur.role_code in ('admin', 'HR_Manager')
  )
  or public.is_admin(uid);
$$;

create or replace function public.is_hr_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'admin'
  )
  or exists (
    select 1 from public.user_roles ur
    where ur.user_id = auth.uid() and ur.role_code in ('admin', 'HR_Manager')
  )
  or public.is_admin(auth.uid());
$$;

grant execute on function public.is_hr(uuid) to authenticated, service_role;
grant execute on function public.is_hr_admin() to authenticated, service_role;

-- ── 2. Documents ─────────────────────────────────────────────────────────────
drop policy if exists "HR Manager can view all documents" on public.employee_documents;
create policy "HR Manager can view all documents" on public.employee_documents
  for select to authenticated using ((select public.is_hr()));

drop policy if exists "HR Manager can create documents for others" on public.employee_documents;
create policy "HR Manager can create documents for others" on public.employee_documents
  for insert to authenticated with check ((select public.is_hr()));

drop policy if exists "HR Manager can update all documents" on public.employee_documents;
create policy "HR Manager can update all documents" on public.employee_documents
  for update to authenticated
  using ((select public.is_hr())) with check ((select public.is_hr()));

drop policy if exists "HR Manager can delete documents" on public.employee_documents;
create policy "HR Manager can delete documents" on public.employee_documents
  for delete to authenticated using ((select public.is_hr()));

-- ── 3. Certifications ────────────────────────────────────────────────────────
drop policy if exists "HR Manager can view all certifications" on public.employee_certifications;
create policy "HR Manager can view all certifications" on public.employee_certifications
  for select to authenticated using ((select public.is_hr()));

drop policy if exists "HR Manager can create certifications for others" on public.employee_certifications;
create policy "HR Manager can create certifications for others" on public.employee_certifications
  for insert to authenticated with check ((select public.is_hr()));

drop policy if exists "HR Manager can update all certifications" on public.employee_certifications;
create policy "HR Manager can update all certifications" on public.employee_certifications
  for update to authenticated
  using ((select public.is_hr())) with check ((select public.is_hr()));

drop policy if exists "HR Manager can delete certifications" on public.employee_certifications;
create policy "HR Manager can delete certifications" on public.employee_certifications
  for delete to authenticated using ((select public.is_hr()));

-- ── 4. Document checklist ────────────────────────────────────────────────────
drop policy if exists "employee_document_checklist_items_manage" on public.employee_document_checklist_items;
create policy "employee_document_checklist_items_manage" on public.employee_document_checklist_items
  for all to authenticated
  using ((select public.is_hr())) with check ((select public.is_hr()));

drop policy if exists "employee_document_checklist_status_manage" on public.employee_document_checklist_status;
create policy "employee_document_checklist_status_manage" on public.employee_document_checklist_status
  for all to authenticated
  using ((select public.is_hr())) with check ((select public.is_hr()));

drop policy if exists "employee_document_checklist_status_read" on public.employee_document_checklist_status;
create policy "employee_document_checklist_status_read" on public.employee_document_checklist_status
  for select to authenticated
  using ((employee_id = (select auth.uid())) or (select public.is_hr()));

-- ── 5. Master history ────────────────────────────────────────────────────────
drop policy if exists "employee_master_history_manage" on public.employee_master_history;
create policy "employee_master_history_manage" on public.employee_master_history
  for all to authenticated
  using ((select public.is_hr())) with check ((select public.is_hr()));

drop policy if exists "employee_master_history_read" on public.employee_master_history;
create policy "employee_master_history_read" on public.employee_master_history
  for select to authenticated
  using ((employee_id = (select auth.uid())) or (select public.is_hr()));

-- ── 6. Master lists ──────────────────────────────────────────────────────────
drop policy if exists "employee_master_lists_manage" on public.employee_master_lists;
create policy "employee_master_lists_manage" on public.employee_master_lists
  for all to authenticated
  using ((select public.is_hr())) with check ((select public.is_hr()));

-- ── 7. Project / WBS assignments (HR, SYSADMIN, and project_manager) ─────────
drop policy if exists "HR and PM can create project assignments" on public.employee_project_assignments;
create policy "HR and PM can create project assignments" on public.employee_project_assignments
  for insert to authenticated
  with check (
    (select public.is_hr())
    or exists (select 1 from public.user_roles ur where ur.user_id = (select auth.uid()) and ur.role_code = 'project_manager')
  );

drop policy if exists "HR and PM can update project assignments" on public.employee_project_assignments;
create policy "HR and PM can update project assignments" on public.employee_project_assignments
  for update to authenticated
  using (
    (select public.is_hr())
    or exists (select 1 from public.user_roles ur where ur.user_id = (select auth.uid()) and ur.role_code = 'project_manager')
  )
  with check (
    (select public.is_hr())
    or exists (select 1 from public.user_roles ur where ur.user_id = (select auth.uid()) and ur.role_code = 'project_manager')
  );

drop policy if exists "HR and PM can delete project assignments" on public.employee_project_assignments;
create policy "HR and PM can delete project assignments" on public.employee_project_assignments
  for delete to authenticated
  using (
    (select public.is_hr())
    or exists (select 1 from public.user_roles ur where ur.user_id = (select auth.uid()) and ur.role_code = 'project_manager')
  );

drop policy if exists "HR and PM can create wbs assignments" on public.employee_wbs_assignments;
create policy "HR and PM can create wbs assignments" on public.employee_wbs_assignments
  for insert to authenticated
  with check (
    (select public.is_hr())
    or exists (select 1 from public.user_roles ur where ur.user_id = (select auth.uid()) and ur.role_code = 'project_manager')
  );

drop policy if exists "HR and PM can update wbs assignments" on public.employee_wbs_assignments;
create policy "HR and PM can update wbs assignments" on public.employee_wbs_assignments
  for update to authenticated
  using (
    (select public.is_hr())
    or exists (select 1 from public.user_roles ur where ur.user_id = (select auth.uid()) and ur.role_code = 'project_manager')
  )
  with check (
    (select public.is_hr())
    or exists (select 1 from public.user_roles ur where ur.user_id = (select auth.uid()) and ur.role_code = 'project_manager')
  );

drop policy if exists "HR and PM can delete wbs assignments" on public.employee_wbs_assignments;
create policy "HR and PM can delete wbs assignments" on public.employee_wbs_assignments
  for delete to authenticated
  using (
    (select public.is_hr())
    or exists (select 1 from public.user_roles ur where ur.user_id = (select auth.uid()) and ur.role_code = 'project_manager')
  );

commit;
