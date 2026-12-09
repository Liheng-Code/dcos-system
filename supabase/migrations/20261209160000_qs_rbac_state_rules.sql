-- QS RBAC, step 7: record-state rules R5 to R8.
--
-- Spec: docs/02-Modules/02-08-Quantity-Surveying/02-08-00-Module-Wide/02-08-00-41-QS-RBAC-Permission-Matrix.md §5.
-- Builds on 20261209100000 (Cost Control RLS) and 20261209120000 (subcontract RLS).
--
-- R5  State locks, for every role (triggers that raise):
--       * BOQ line with baseline_status 'locked': quantity, rate, description, unit, contingency, provisional flag,
--         currency, section and project are frozen; no new line in a locked section. Reopening a line
--         (baseline_status away from 'locked') needs qs.boq approve.
--       * Progress claim (IPC) submitted or client reviewed: the claimed lines are frozen; only the client
--         adjustment and certified_* columns change. Certified or paid: the claim and its lines are frozen, except
--         certified -> paid, paid_at, ar_invoice_id, submission_document_id.
--       * VO approved or implemented: frozen except approved -> implemented; no line or approval changes.
--       * Subcontract IPC certified or paid, subcontract variation approved or implemented: the same.
--       * Approved budget revisions and decided contingency drawdowns are frozen.
--       The tender price lock already exists (tender_lock_guard, escape dcos.tender_unlock).
--       Escape for repairs by the database owner: set local dcos.qs_unlock = 'on'. Writes made by another trigger
--       (pg_trigger_depth() > 1, e.g. foreign-key cascades) are not checked.
-- R6  Segregation of duties (triggers): the preparer of a claim, the submitter (or creator) of a VO, the person
--       who raised a budget revision or a contingency drawdown, and the requester of a retention release cannot
--       approve it. Approval rows are recorded under the signed-in user. Checks apply only to signed-in users.
--       New column qs_progress_claims.created_by (default auth.uid()); older claims have none and are not checked.
-- R7  Ledgers are written by the database only: no insert, update or delete policy on qs_retention_ledger and
--       qs_advance_recovery_ledger. Certifying a claim writes its retention deduction and advance recovery rows
--       (trigger). Retention releases go through qs_request_retention_release() and
--       qs_decide_retention_release(). qs_audit_log and qs_notifications were already closed (steps 1 and 9).
-- R8  No delete after submit: delete policies keep their permission check and now also need the record to be a
--       draft (claims, VOs, subcontract IPCs and variations, BOQ headers), pending (contingency drawdowns),
--       unapproved (budget revisions) or unlocked (BOQ lines, claim / VO lines and approvals).

-- ── Helpers ──────────────────────────────────────────────────────────────────────────────────────────────────────

create or replace function public.qs_lock_bypass()
returns boolean
language sql
stable
set search_path to 'public'
as $$
  select coalesce(current_setting('dcos.qs_unlock', true), '') = 'on' or pg_trigger_depth() > 1;
$$;

create or replace function public.qs_claim_status(p_claim_id uuid)
returns text language sql stable security definer set search_path to 'public'
as $$ select status from qs_progress_claims where id = p_claim_id; $$;

create or replace function public.qs_vo_status(p_vo_id uuid)
returns text language sql stable security definer set search_path to 'public'
as $$ select status from qs_variation_orders where id = p_vo_id; $$;

create or replace function public.qs_subcontract_ipc_status(p_ipc_id uuid)
returns text language sql stable security definer set search_path to 'public'
as $$ select status from subcontract_ipcs where id = p_ipc_id; $$;

revoke all on function public.qs_claim_status(uuid) from public, anon;
revoke all on function public.qs_vo_status(uuid) from public, anon;
revoke all on function public.qs_subcontract_ipc_status(uuid) from public, anon;
grant execute on function public.qs_claim_status(uuid) to authenticated, service_role;
grant execute on function public.qs_vo_status(uuid) to authenticated, service_role;
grant execute on function public.qs_subcontract_ipc_status(uuid) to authenticated, service_role;

-- Claim stages in which the claim's lines and internal approvals may still change.
create or replace function public.qs_claim_is_open(p_status text)
returns boolean language sql immutable
as $$ select coalesce(p_status, 'draft') in ('draft', 'internal_review', 'pm_endorsed', 'rejected'); $$;

-- ── R5: BOQ lines ────────────────────────────────────────────────────────────────────────────────────────────────

create or replace function public.qs_boq_item_lock_guard()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if qs_lock_bypass() then return new; end if;

  if tg_op = 'INSERT' then
    if exists (select 1 from qs_boq_sections s where s.id = new.boq_section_id and s.baseline_status = 'locked') then
      raise exception 'This BOQ section is locked. Reopen the baseline before adding lines.' using errcode = 'check_violation';
    end if;
    return new;
  end if;

  if old.baseline_status is distinct from 'locked' then return new; end if;

  if (new.project_id, new.boq_section_id, new.description, new.unit, new.quantity, new.unit_rate,
      new.contingency_pct, new.is_provisional, new.currency)
     is distinct from
     (old.project_id, old.boq_section_id, old.description, old.unit, old.quantity, old.unit_rate,
      old.contingency_pct, old.is_provisional, old.currency) then
    raise exception 'BOQ line % is locked. Reopen the baseline before changing quantity, rate or description.',
      coalesce(old.item_no, old.id::text) using errcode = 'check_violation';
  end if;

  if new.baseline_status is distinct from 'locked' and auth.uid() is not null
     and not qs_can(old.project_id, 'qs', 'boq', 'approve') then
    raise exception 'Reopening a locked BOQ line needs BOQ approval rights.' using errcode = 'insufficient_privilege';
  end if;
  return new;
end $$;

drop trigger if exists trg_qs_boq_items_lock on public.qs_boq_items;
create trigger trg_qs_boq_items_lock before insert or update on public.qs_boq_items
  for each row execute function public.qs_boq_item_lock_guard();

-- ── R5: progress claims and their lines ──────────────────────────────────────────────────────────────────────────

alter table public.qs_progress_claims add column if not exists created_by uuid default auth.uid();
comment on column public.qs_progress_claims.created_by is 'Preparer of the claim (R6: cannot approve it). Null on claims made before 2026-12-09.';

create or replace function public.qs_claim_lock_guard()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if qs_lock_bypass() then return new; end if;
  if old.status not in ('certified', 'paid') then return new; end if;

  if new.status is distinct from old.status and not (old.status = 'certified' and new.status = 'paid') then
    raise exception 'Claim % is %; its status cannot go back.', old.claim_number, old.status using errcode = 'check_violation';
  end if;
  if (to_jsonb(new) - array['status', 'paid_at', 'ar_invoice_id', 'submission_document_id', 'updated_at'])
     is distinct from
     (to_jsonb(old) - array['status', 'paid_at', 'ar_invoice_id', 'submission_document_id', 'updated_at']) then
    raise exception 'Claim % is % and cannot be changed.', old.claim_number, old.status using errcode = 'check_violation';
  end if;
  return new;
end $$;

drop trigger if exists trg_qs_progress_claims_lock on public.qs_progress_claims;
create trigger trg_qs_progress_claims_lock before update on public.qs_progress_claims
  for each row execute function public.qs_claim_lock_guard();

create or replace function public.qs_claim_item_lock_guard()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_status text := qs_claim_status(new.claim_id);
  -- Columns the QS records after submission (client adjustment, certification).
  v_after_submit text[] := array['client_adjustment', 'adjustment_reason', 'certified_this_period',
                                 'certified_materials_stored', 'certified_variance_reason', 'updated_at',
                                 'total_to_date', 'pct_complete'];
begin
  if qs_lock_bypass() or qs_claim_is_open(v_status) then return new; end if;

  if v_status in ('certified', 'paid') or tg_op = 'INSERT' then
    raise exception 'This claim is % and its lines cannot be changed.', v_status using errcode = 'check_violation';
  end if;
  if tg_op = 'UPDATE' and old.claim_id is distinct from new.claim_id then
    raise exception 'A claim line cannot move to another claim.' using errcode = 'check_violation';
  end if;
  -- submitted / client_reviewed: claimed quantities are frozen
  if (to_jsonb(new) - v_after_submit) is distinct from (to_jsonb(old) - v_after_submit) then
    raise exception 'This claim is %: claimed values are frozen. Record the client''s figures as adjustments or certified values.',
      v_status using errcode = 'check_violation';
  end if;
  return new;
end $$;

drop trigger if exists trg_qs_claim_items_lock on public.qs_claim_items;
create trigger trg_qs_claim_items_lock before insert or update on public.qs_claim_items
  for each row execute function public.qs_claim_item_lock_guard();

-- ── R5: variation orders and their lines ─────────────────────────────────────────────────────────────────────────

create or replace function public.qs_vo_lock_guard()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if qs_lock_bypass() then return new; end if;
  if old.status not in ('approved', 'implemented') then return new; end if;

  if new.status is distinct from old.status and not (old.status = 'approved' and new.status = 'implemented') then
    raise exception 'VO % is %; its status cannot go back.', old.vo_number, old.status using errcode = 'check_violation';
  end if;
  if (to_jsonb(new) - array['status', 'updated_at']) is distinct from (to_jsonb(old) - array['status', 'updated_at']) then
    raise exception 'VO % is % and cannot be changed.', old.vo_number, old.status using errcode = 'check_violation';
  end if;
  return new;
end $$;

drop trigger if exists trg_qs_variation_orders_lock on public.qs_variation_orders;
create trigger trg_qs_variation_orders_lock before update on public.qs_variation_orders
  for each row execute function public.qs_vo_lock_guard();

create or replace function public.qs_vo_item_lock_guard()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare v_status text := qs_vo_status(new.vo_id);
begin
  if qs_lock_bypass() then return new; end if;
  if v_status in ('approved', 'implemented')
     or (tg_op = 'UPDATE' and qs_vo_status(old.vo_id) in ('approved', 'implemented')) then
    raise exception 'This VO is % and its lines cannot be changed.', v_status using errcode = 'check_violation';
  end if;
  return new;
end $$;

drop trigger if exists trg_qs_vo_items_lock on public.qs_vo_items;
create trigger trg_qs_vo_items_lock before insert or update on public.qs_vo_items
  for each row execute function public.qs_vo_item_lock_guard();

-- ── R5: subcontract IPCs and variations ──────────────────────────────────────────────────────────────────────────

create or replace function public.subcontract_ipc_lock_guard()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if qs_lock_bypass() then return new; end if;
  if old.status not in ('certified', 'paid') then return new; end if;

  if new.status is distinct from old.status and not (old.status = 'certified' and new.status = 'paid') then
    raise exception 'Subcontract IPC % is %; its status cannot go back.', old.ipc_no, old.status using errcode = 'check_violation';
  end if;
  if (to_jsonb(new) - array['status', 'paid_date', 'updated_at']) is distinct from (to_jsonb(old) - array['status', 'paid_date', 'updated_at']) then
    raise exception 'Subcontract IPC % is % and cannot be changed.', old.ipc_no, old.status using errcode = 'check_violation';
  end if;
  return new;
end $$;

drop trigger if exists trg_subcontract_ipcs_lock on public.subcontract_ipcs;
create trigger trg_subcontract_ipcs_lock before update on public.subcontract_ipcs
  for each row execute function public.subcontract_ipc_lock_guard();

create or replace function public.subcontract_ipc_item_lock_guard()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare v_status text := qs_subcontract_ipc_status(new.ipc_id);
begin
  if qs_lock_bypass() then return new; end if;
  if v_status in ('certified', 'paid')
     or (tg_op = 'UPDATE' and qs_subcontract_ipc_status(old.ipc_id) in ('certified', 'paid')) then
    raise exception 'This subcontract IPC is % and its lines cannot be changed.', v_status using errcode = 'check_violation';
  end if;
  return new;
end $$;

drop trigger if exists trg_subcontract_ipc_items_lock on public.subcontract_ipc_items;
create trigger trg_subcontract_ipc_items_lock before insert or update on public.subcontract_ipc_items
  for each row execute function public.subcontract_ipc_item_lock_guard();

create or replace function public.subcontract_variation_lock_guard()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if qs_lock_bypass() then return new; end if;
  if old.status not in ('approved', 'implemented') then return new; end if;

  if new.status is distinct from old.status and not (old.status = 'approved' and new.status = 'implemented') then
    raise exception 'Subcontract variation % is %; its status cannot go back.', old.variation_no, old.status using errcode = 'check_violation';
  end if;
  if (to_jsonb(new) - array['status', 'updated_at']) is distinct from (to_jsonb(old) - array['status', 'updated_at']) then
    raise exception 'Subcontract variation % is % and cannot be changed.', old.variation_no, old.status using errcode = 'check_violation';
  end if;
  return new;
end $$;

drop trigger if exists trg_subcontract_variations_lock on public.subcontract_variations;
create trigger trg_subcontract_variations_lock before update on public.subcontract_variations
  for each row execute function public.subcontract_variation_lock_guard();

-- ── R6: segregation of duties on approvals ───────────────────────────────────────────────────────────────────────

create or replace function public.qs_claim_approval_guard()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare v_claim record;
begin
  select status, created_by, claim_number into v_claim from qs_progress_claims where id = new.claim_id;
  if not qs_lock_bypass() and not qs_claim_is_open(v_claim.status) then
    raise exception 'Claim % is %; its internal approvals cannot change.', v_claim.claim_number, v_claim.status
      using errcode = 'check_violation';
  end if;
  if auth.uid() is null then return new; end if;

  if new.user_id is null then new.user_id := auth.uid(); end if;
  if new.user_id <> auth.uid() then
    raise exception 'An approval decision is recorded under your own name.' using errcode = 'insufficient_privilege';
  end if;
  if new.decision = 'approved' and v_claim.created_by = auth.uid() then
    raise exception 'You prepared claim %, so someone else must approve it (segregation of duties).', v_claim.claim_number
      using errcode = 'insufficient_privilege';
  end if;
  return new;
end $$;

drop trigger if exists trg_qs_claim_approvals_guard on public.qs_claim_approvals;
create trigger trg_qs_claim_approvals_guard before insert or update on public.qs_claim_approvals
  for each row execute function public.qs_claim_approval_guard();

create or replace function public.qs_vo_approval_guard()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare v_vo record;
begin
  select status, vo_number, coalesce(submitted_by, created_by) as raised_by into v_vo
  from qs_variation_orders where id = new.vo_id;
  if not qs_lock_bypass() and v_vo.status in ('approved', 'implemented') then
    raise exception 'VO % is %; its approvals cannot change.', v_vo.vo_number, v_vo.status using errcode = 'check_violation';
  end if;
  if auth.uid() is null then return new; end if;

  if new.user_id is null then new.user_id := auth.uid(); end if;
  if new.user_id <> auth.uid() then
    raise exception 'An approval decision is recorded under your own name.' using errcode = 'insufficient_privilege';
  end if;
  if new.decision = 'approved' and v_vo.raised_by = auth.uid() then
    raise exception 'You submitted VO %, so someone else must approve it (segregation of duties).', v_vo.vo_number
      using errcode = 'insufficient_privilege';
  end if;
  return new;
end $$;

drop trigger if exists trg_qs_vo_approvals_guard on public.qs_vo_approvals;
create trigger trg_qs_vo_approvals_guard before insert or update on public.qs_vo_approvals
  for each row execute function public.qs_vo_approval_guard();

create or replace function public.qs_vo_approve_guard()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if auth.uid() is null or new.status <> 'approved' or old.status = 'approved' then return new; end if;
  if coalesce(old.submitted_by, old.created_by) = auth.uid() then
    raise exception 'You submitted VO %, so someone else must approve it (segregation of duties).', old.vo_number
      using errcode = 'insufficient_privilege';
  end if;
  new.approved_by := auth.uid();
  return new;
end $$;

drop trigger if exists trg_qs_variation_orders_sod on public.qs_variation_orders;
create trigger trg_qs_variation_orders_sod before update on public.qs_variation_orders
  for each row execute function public.qs_vo_approve_guard();

create or replace function public.qs_budget_revision_guard()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if tg_op = 'UPDATE' and old.approved_by is not null and not qs_lock_bypass() then
    raise exception 'This budget revision is approved and cannot be changed.' using errcode = 'check_violation';
  end if;
  if auth.uid() is null or new.approved_by is null then return new; end if;
  if new.revised_by = auth.uid() then
    raise exception 'You raised this budget revision, so someone else must approve it (segregation of duties).'
      using errcode = 'insufficient_privilege';
  end if;
  new.approved_by := auth.uid();
  return new;
end $$;

drop trigger if exists trg_qs_budget_revisions_guard on public.qs_budget_revisions;
create trigger trg_qs_budget_revisions_guard before insert or update on public.qs_budget_revisions
  for each row execute function public.qs_budget_revision_guard();

create or replace function public.qs_contingency_drawdown_guard()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if tg_op = 'UPDATE' and old.status <> 'pending' and not qs_lock_bypass() then
    raise exception 'This contingency drawdown is % and cannot be changed.', old.status using errcode = 'check_violation';
  end if;
  if auth.uid() is null or new.status = 'pending' then return new; end if;
  if new.status = 'approved' and new.created_by = auth.uid() then
    raise exception 'You raised this drawdown, so someone else must approve it (segregation of duties).'
      using errcode = 'insufficient_privilege';
  end if;
  new.approved_by := auth.uid();
  return new;
end $$;

drop trigger if exists trg_qs_contingency_drawdowns_guard on public.qs_contingency_drawdowns;
create trigger trg_qs_contingency_drawdowns_guard before insert or update on public.qs_contingency_drawdowns
  for each row execute function public.qs_contingency_drawdown_guard();

-- ── R7: ledgers written by the database only ─────────────────────────────────────────────────────────────────────

drop policy if exists qs_retention_ledger_rbac_insert on public.qs_retention_ledger;
drop policy if exists qs_retention_ledger_rbac_update on public.qs_retention_ledger;
drop policy if exists qs_retention_ledger_rbac_delete on public.qs_retention_ledger;
drop policy if exists qs_advance_recovery_ledger_rbac_insert on public.qs_advance_recovery_ledger;
drop policy if exists qs_advance_recovery_ledger_rbac_update on public.qs_advance_recovery_ledger;
drop policy if exists qs_advance_recovery_ledger_rbac_delete on public.qs_advance_recovery_ledger;

-- Certifying a claim posts its retention deduction and advance recovery (once per claim).
create or replace function public.qs_claim_certified_ledgers()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if new.status <> 'certified' or old.status = 'certified' then return new; end if;

  if coalesce(new.retention_amount, 0) > 0 and not exists (
       select 1 from qs_retention_ledger where claim_id = new.id and transaction_type = 'deduction') then
    insert into qs_retention_ledger (project_id, claim_id, transaction_type, amount, approval_status, created_by)
    values (new.project_id, new.id, 'deduction', new.retention_amount, 'approved', auth.uid());
  end if;

  if coalesce(new.advance_recovery_this_period, 0) > 0 and not exists (
       select 1 from qs_advance_recovery_ledger where claim_id = new.id) then
    insert into qs_advance_recovery_ledger (project_id, claim_id, amount, created_by)
    values (new.project_id, new.id, new.advance_recovery_this_period, auth.uid());
  end if;
  return new;
end $$;

drop trigger if exists trg_qs_progress_claims_certified_ledgers on public.qs_progress_claims;
create trigger trg_qs_progress_claims_certified_ledgers after update of status on public.qs_progress_claims
  for each row execute function public.qs_claim_certified_ledgers();

-- Request a retention release (pending until decided). Returns the new ledger row id.
create or replace function public.qs_request_retention_release(
  p_project_id uuid,
  p_amount numeric,
  p_release_trigger text,
  p_expected_release_date date default null,
  p_notes text default null
) returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_available numeric;
  v_id uuid;
begin
  if not qs_can(p_project_id, 'qs', 'retention', 'can_create') then
    raise exception 'You do not have rights to request a retention release on this project.' using errcode = 'insufficient_privilege';
  end if;
  if coalesce(p_amount, 0) <= 0 then
    raise exception 'The release amount must be more than zero.' using errcode = 'check_violation';
  end if;

  perform 1 from projects where id = p_project_id for update;  -- one request at a time per project
  select coalesce(sum(case when transaction_type = 'deduction' then amount else 0 end), 0)
       - coalesce(sum(case when transaction_type = 'release' and coalesce(approval_status, 'approved') in ('approved', 'pending')
                           then amount else 0 end), 0)
    into v_available
  from qs_retention_ledger where project_id = p_project_id;

  if p_amount > v_available then
    raise exception 'The release (%) is more than the retention still held and not already requested (%).', p_amount, v_available
      using errcode = 'check_violation';
  end if;

  insert into qs_retention_ledger (project_id, transaction_type, amount, release_trigger, expected_release_date,
                                   notes, approval_status, created_by)
  values (p_project_id, 'release', p_amount, p_release_trigger, p_expected_release_date, p_notes, 'pending', auth.uid())
  returning id into v_id;
  return v_id;
end $$;

-- Approve or reject a pending retention release. The requester cannot decide their own request (R6).
create or replace function public.qs_decide_retention_release(p_id uuid, p_decision text default 'approved')
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare v_row qs_retention_ledger%rowtype;
begin
  if p_decision not in ('approved', 'rejected') then
    raise exception 'Decision must be approved or rejected.' using errcode = 'check_violation';
  end if;
  select * into v_row from qs_retention_ledger where id = p_id for update;
  if not found or v_row.transaction_type <> 'release' then
    raise exception 'Retention release not found.' using errcode = 'no_data_found';
  end if;
  if not (qs_can(v_row.project_id, 'qs', 'retention', 'approve') or qs_can(v_row.project_id, 'qs', 'retention_override', 'approve')) then
    raise exception 'You do not have rights to approve retention releases on this project.' using errcode = 'insufficient_privilege';
  end if;
  if coalesce(v_row.approval_status, 'approved') <> 'pending' then
    raise exception 'This retention release is already %.', v_row.approval_status using errcode = 'check_violation';
  end if;
  if v_row.created_by = auth.uid() then
    raise exception 'You requested this release, so someone else must decide it (segregation of duties).'
      using errcode = 'insufficient_privilege';
  end if;

  update qs_retention_ledger
  set approval_status = p_decision,
      approved_by = auth.uid(),
      approved_at = now(),
      actual_release_date = case when p_decision = 'approved' then dcos_today() end
  where id = p_id;
  return p_id;
end $$;

revoke all on function public.qs_request_retention_release(uuid, numeric, text, date, text) from public, anon;
revoke all on function public.qs_decide_retention_release(uuid, text) from public, anon;
grant execute on function public.qs_request_retention_release(uuid, numeric, text, date, text) to authenticated, service_role;
grant execute on function public.qs_decide_retention_release(uuid, text) to authenticated, service_role;

-- ── R8: no delete after submit ───────────────────────────────────────────────────────────────────────────────────

do $$
declare
  r record;
  v_qual text;
begin
  for r in
    select * from (values
      ('qs_progress_claims',       'qs_progress_claims_rbac_delete',       $c$status = 'draft'$c$),
      ('qs_claim_items',           'qs_claim_items_rbac_delete',           $c$qs_claim_is_open(qs_claim_status(claim_id))$c$),
      ('qs_claim_approvals',       'qs_claim_approvals_rbac_delete',       $c$qs_claim_is_open(qs_claim_status(claim_id))$c$),
      ('qs_variation_orders',      'qs_variation_orders_rbac_delete',      $c$status = 'draft'$c$),
      ('qs_vo_items',              'qs_vo_items_rbac_delete',              $c$coalesce(qs_vo_status(vo_id), 'draft') not in ('approved', 'implemented')$c$),
      ('qs_vo_approvals',          'qs_vo_approvals_rbac_delete',          $c$coalesce(qs_vo_status(vo_id), 'draft') not in ('approved', 'implemented')$c$),
      ('qs_budget_revisions',      'qs_budget_revisions_rbac_delete',      $c$approved_by is null$c$),
      ('qs_contingency_drawdowns', 'qs_contingency_drawdowns_rbac_delete', $c$status = 'pending'$c$),
      ('qs_boq',                   'qs_boq_rbac_delete',                   $c$status = 'draft'$c$),
      ('qs_boq_items',             'qs_boq_items_rbac_delete',             $c$baseline_status is distinct from 'locked'$c$),
      ('subcontract_ipcs',         'subcontract_ipcs_rbac_delete',         $c$status = 'draft'$c$),
      ('subcontract_ipc_items',    'subcontract_ipc_items_rbac_delete',    $c$coalesce(qs_subcontract_ipc_status(ipc_id), 'draft') not in ('certified', 'paid')$c$),
      ('subcontract_variations',   'subcontract_variations_rbac_delete',   $c$status = 'draft'$c$)
    ) as t(tbl, pol, extra)
  loop
    select qual into v_qual from pg_policies where schemaname = 'public' and tablename = r.tbl and policyname = r.pol;
    if v_qual is null then
      raise exception 'R8: delete policy %.% not found', r.tbl, r.pol;
    end if;
    execute format('alter policy %I on public.%I using ((%s) and (%s))', r.pol, r.tbl, v_qual, r.extra);
  end loop;
end $$;
