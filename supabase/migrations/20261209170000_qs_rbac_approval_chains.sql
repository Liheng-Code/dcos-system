-- QS RBAC step 8 (R10): approval chains come from configuration, not from role lists in the app.
-- Doc: docs/02-Modules/02-08-Quantity-Surveying/02-08-00-Module-Wide/02-08-00-41-QS-RBAC-Permission-Matrix.md §5 R10.
--
-- Before: the claim chain (QS → PM), the VO chain with its 5,000 / 50,000 thresholds and the
-- tender bid-approval steps were hard-coded role arrays in the app; the database accepted any
-- decision from anyone with the approve permission.
--
-- After:
--   * project_approval_flows holds three more flow types: qs_claim_approval, qs_vo_approval,
--     tender_bid_approval. role_chain for these is an array of step objects:
--       {"step": 1, "code": "PM", "label": "Project Manager", "roles": ["L3","L0"], "min_amount": 0}
--     (tender steps use the fixed names technical / commercial / price / management).
--     A project without a row uses qs_default_approval_chain(), the old behaviour.
--   * qs_approval_steps(project, flow, amount) returns the chain with can_decide for the caller;
--     the app reads this instead of role lists.
--   * Decisions are checked in the database: the step must be in the chain (VO: for its amount),
--     the user must hold one of the step's roles, earlier steps must be approved, and the
--     document must be in its approval status. approver_role is taken from the chain.
--   * A claim reaches pm_endorsed, and a VO approved, only when every step is approved.
--   * Who may change a QS chain: new permission qs.approval_chains configure (Directors).
-- Escape for repairs: set local dcos.qs_unlock = 'on' (qs_lock_bypass()).
-- Additive: widens one CHECK, adds functions, triggers, policies and permission rows.

-- ── 1. Flow types ────────────────────────────────────────────────────────────

alter table public.project_approval_flows drop constraint if exists project_approval_flows_flow_type_check;
alter table public.project_approval_flows add constraint project_approval_flows_flow_type_check
  check (flow_type = any (array[
    'drawing_approval', 'rfi_response', 'material_approval', 'method_statement', 'pr_po_approval',
    'inspection_request', 'ncr_closeout',
    'qs_claim_approval', 'qs_vo_approval', 'tender_bid_approval'
  ]));

-- ── 2. Defaults and lookups ──────────────────────────────────────────────────

create or replace function public.qs_default_approval_chain(p_flow_type text)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select case p_flow_type
    when 'qs_claim_approval' then '[
      {"step": 1, "code": "QS", "label": "QS Manager Review", "roles": ["QS", "L0", "L1", "L2"]},
      {"step": 2, "code": "PM", "label": "PM Endorsement",    "roles": ["L3", "L0", "L1", "L2"]}
    ]'::jsonb
    when 'qs_vo_approval' then '[
      {"step": 1, "code": "PM",       "label": "Project Manager",     "roles": ["L3", "L0", "L1", "L2"], "min_amount": 0},
      {"step": 2, "code": "QS",       "label": "QS Manager",          "roles": ["QS", "L0", "L1", "L2"], "min_amount": 5000},
      {"step": 3, "code": "Director", "label": "Commercial Director", "roles": ["L0", "L1", "L2"],       "min_amount": 50000}
    ]'::jsonb
    when 'tender_bid_approval' then '[
      {"step": "technical",  "code": "Technical",  "label": "Technical Review",    "roles": ["L0", "L1", "L2", "L3", "L4", "L5"]},
      {"step": "commercial", "code": "Commercial", "label": "Commercial Review",   "roles": ["L0", "L1", "L2", "QS"]},
      {"step": "price",      "code": "Price",      "label": "Price Review",        "roles": ["L0", "L1", "L2", "QS"]},
      {"step": "management", "code": "Management", "label": "Management Approval", "roles": ["L0", "L1", "L2"]}
    ]'::jsonb
  end;
$$;

-- The configured chain for a project, else the default. Older rows were saved as a JSON string
-- holding an array (JSON.stringify), so a string value is unwrapped first.
create or replace function public.qs_approval_chain_config(p_project_id uuid, p_flow_type text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare v jsonb;
begin
  if p_project_id is not null then
    select role_chain into v from project_approval_flows where project_id = p_project_id and flow_type = p_flow_type;
    if v is not null and jsonb_typeof(v) = 'string' then v := (v #>> '{}')::jsonb; end if;
  end if;
  if v is null or jsonb_typeof(v) <> 'array' or jsonb_array_length(v) = 0 then
    v := qs_default_approval_chain(p_flow_type);
  end if;
  return v;
end $$;

-- Does the signed-in user hold one of these roles, company-wide or on this project?
create or replace function public.qs_user_has_project_role(p_project_id uuid, p_roles jsonb)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null and exists (
    select 1
    from role_assignments ra
    where ra.user_id = auth.uid()
      and (ra.scope_type = 'company' or (ra.scope_type = 'project' and ra.project_id = p_project_id))
      and ra.valid_from <= dcos_today()
      and (ra.valid_to is null or ra.valid_to >= dcos_today()) and ra.revoked_at is null
      and ra.role_code in (select jsonb_array_elements_text(coalesce(p_roles, '[]'::jsonb)))
  );
$$;

-- Steps that apply to an amount (VO thresholds). A step without min_amount always applies.
create or replace function public.qs_chain_for_amount(p_chain jsonb, p_amount numeric)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select coalesce(jsonb_agg(s order by o), '[]'::jsonb)
  from jsonb_array_elements(p_chain) with ordinality as e(s, o)
  where p_amount is null or coalesce((s ->> 'min_amount')::numeric, 0) <= p_amount;
$$;

-- For the app: the chain with can_decide for the caller. p_amount filters VO steps; null = all steps.
create or replace function public.qs_approval_steps(p_project_id uuid, p_flow_type text, p_amount numeric default null)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(s || jsonb_build_object('can_decide', qs_user_has_project_role(p_project_id, s -> 'roles')) order by o), '[]'::jsonb)
  from jsonb_array_elements(qs_chain_for_amount(qs_approval_chain_config(p_project_id, p_flow_type), p_amount))
       with ordinality as e(s, o);
$$;

revoke execute on function public.qs_approval_chain_config(uuid, text) from public, anon;
revoke execute on function public.qs_user_has_project_role(uuid, jsonb) from public, anon;
revoke execute on function public.qs_approval_steps(uuid, text, numeric) from public, anon;
grant execute on function public.qs_approval_chain_config(uuid, text) to authenticated, service_role;
grant execute on function public.qs_user_has_project_role(uuid, jsonb) to authenticated, service_role;
grant execute on function public.qs_approval_steps(uuid, text, numeric) to authenticated, service_role;

-- ── 3. Chain validation on save ──────────────────────────────────────────────

create or replace function public.qs_approval_flow_validate()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_chain jsonb;
  v_step jsonb;
  v_i int := 0;
  v_prev numeric := -1;
  v_names text[];
begin
  if new.flow_type not in ('qs_claim_approval', 'qs_vo_approval', 'tender_bid_approval') then return new; end if;

  v_chain := new.role_chain;
  if jsonb_typeof(v_chain) = 'string' then v_chain := (v_chain #>> '{}')::jsonb; end if;
  if jsonb_typeof(v_chain) <> 'array' or jsonb_array_length(v_chain) = 0 then
    raise exception 'An approval chain needs at least one step.' using errcode = 'check_violation';
  end if;

  for v_step in select s from jsonb_array_elements(v_chain) s loop
    v_i := v_i + 1;
    if jsonb_typeof(v_step) <> 'object' or coalesce(trim(v_step ->> 'label'), '') = '' then
      raise exception 'Step % needs a label.', v_i using errcode = 'check_violation';
    end if;
    if jsonb_typeof(v_step -> 'roles') <> 'array' or jsonb_array_length(v_step -> 'roles') = 0 then
      raise exception 'Step % (%) needs at least one role.', v_i, v_step ->> 'label' using errcode = 'check_violation';
    end if;
    if exists (select 1 from jsonb_array_elements_text(v_step -> 'roles') r where r not in (select code from roles)) then
      raise exception 'Step % (%) names a role that does not exist.', v_i, v_step ->> 'label' using errcode = 'check_violation';
    end if;
    if new.flow_type = 'qs_vo_approval' then
      if coalesce((v_step ->> 'min_amount')::numeric, 0) < v_prev then
        raise exception 'VO step thresholds must not go down (step %).', v_i using errcode = 'check_violation';
      end if;
      v_prev := coalesce((v_step ->> 'min_amount')::numeric, 0);
    end if;
  end loop;

  if new.flow_type = 'tender_bid_approval' then
    select array_agg(s ->> 'step' order by s ->> 'step') into v_names from jsonb_array_elements(v_chain) s;
    if v_names is distinct from array['commercial', 'management', 'price', 'technical'] then
      raise exception 'The bid approval chain has exactly the steps technical, commercial, price and management.'
        using errcode = 'check_violation';
    end if;
  else
    -- Claim and VO steps are numbered by their order; the first step of a VO chain always applies.
    select jsonb_agg(s || jsonb_build_object('step', o::int) order by o) into v_chain
    from jsonb_array_elements(v_chain) with ordinality as e(s, o);
    if new.flow_type = 'qs_vo_approval' then
      v_chain := jsonb_set(v_chain, '{0,min_amount}', '0'::jsonb);
    end if;
  end if;

  new.role_chain := v_chain;
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists trg_project_approval_flows_validate on public.project_approval_flows;
create trigger trg_project_approval_flows_validate
  before insert or update on public.project_approval_flows
  for each row execute function public.qs_approval_flow_validate();

-- ── 4. Who may change a QS chain ─────────────────────────────────────────────

insert into public.role_permissions (role_code, module, action)
select code, 'qs', 'approval_chains' from public.roles
on conflict (role_code, module, action) do nothing;

update public.role_permissions set view = true, configure = true
where module = 'qs' and action = 'approval_chains' and role_code in ('L0', 'L1', 'L2');
update public.role_permissions set view = true
where module = 'qs' and action = 'approval_chains' and role_code in ('L3', 'QS', 'FM', 'PFM');

drop policy if exists "Authenticated users can manage project approval flows" on public.project_approval_flows;

-- Other modules' flow types keep their previous rule (any signed-in user); QS flow types need the permission.
create policy project_approval_flows_insert on public.project_approval_flows
  for insert to authenticated
  with check (
    flow_type not in ('qs_claim_approval', 'qs_vo_approval', 'tender_bid_approval')
    or qs_can(project_id, 'qs', 'approval_chains', 'configure')
  );
create policy project_approval_flows_update on public.project_approval_flows
  for update to authenticated
  using (
    flow_type not in ('qs_claim_approval', 'qs_vo_approval', 'tender_bid_approval')
    or qs_can(project_id, 'qs', 'approval_chains', 'configure')
  )
  with check (
    flow_type not in ('qs_claim_approval', 'qs_vo_approval', 'tender_bid_approval')
    or qs_can(project_id, 'qs', 'approval_chains', 'configure')
  );
create policy project_approval_flows_delete on public.project_approval_flows
  for delete to authenticated
  using (
    flow_type not in ('qs_claim_approval', 'qs_vo_approval', 'tender_bid_approval')
    or qs_can(project_id, 'qs', 'approval_chains', 'configure')
  );

-- ── 5. Decisions follow the chain ────────────────────────────────────────────

-- Shared check for one decision. Returns the step's code (stored as approver_role).
create or replace function public.qs_check_chain_decision(
  p_project_id uuid, p_flow_type text, p_amount numeric, p_step text, p_decision text, p_done text[], p_doc text
) returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_chain jsonb := qs_chain_for_amount(qs_approval_chain_config(p_project_id, p_flow_type), p_amount);
  v_def jsonb;
  v_ord int;
  v_missing text;
begin
  select s, o into v_def, v_ord
  from jsonb_array_elements(v_chain) with ordinality as e(s, o)
  where s ->> 'step' = p_step;
  if v_def is null then
    raise exception 'Step % is not in the approval chain of %.', p_step, p_doc using errcode = 'check_violation';
  end if;
  if p_decision is distinct from 'pending' and not qs_user_has_project_role(p_project_id, v_def -> 'roles') then
    raise exception '% (step %) is decided by one of these roles: %.', v_def ->> 'label', p_step,
      (select string_agg(r, ', ') from jsonb_array_elements_text(v_def -> 'roles') r)
      using errcode = 'insufficient_privilege';
  end if;
  if p_decision is distinct from 'pending' and p_flow_type <> 'tender_bid_approval' then
    select string_agg(s ->> 'label', ', ' order by o) into v_missing
    from jsonb_array_elements(v_chain) with ordinality as e(s, o)
    where o < v_ord and not (s ->> 'step' = any (coalesce(p_done, '{}')));
    if v_missing is not null then
      raise exception 'Earlier steps of % are not approved yet: %.', p_doc, v_missing using errcode = 'check_violation';
    end if;
  end if;
  return coalesce(v_def ->> 'code', v_def ->> 'label');
end $$;

revoke execute on function public.qs_check_chain_decision(uuid, text, numeric, text, text, text[], text) from public, anon;
grant execute on function public.qs_check_chain_decision(uuid, text, numeric, text, text, text[], text) to authenticated, service_role;

-- Claim approvals: R6 checks kept, chain checks added.
create or replace function public.qs_claim_approval_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare v_claim record; v_done text[];
begin
  select project_id, status, created_by, claim_number into v_claim from qs_progress_claims where id = new.claim_id;
  if not qs_lock_bypass() and not qs_claim_is_open(v_claim.status) then
    raise exception 'Claim % is %; its internal approvals cannot change.', v_claim.claim_number, v_claim.status
      using errcode = 'check_violation';
  end if;
  if auth.uid() is null or qs_lock_bypass() then return new; end if;

  if new.user_id is null then new.user_id := auth.uid(); end if;
  if new.user_id <> auth.uid() then
    raise exception 'An approval decision is recorded under your own name.' using errcode = 'insufficient_privilege';
  end if;
  if new.decision = 'approved' and v_claim.created_by = auth.uid() then
    raise exception 'You prepared claim %, so someone else must approve it (segregation of duties).', v_claim.claim_number
      using errcode = 'insufficient_privilege';
  end if;
  if new.decision <> 'pending' and v_claim.status <> 'internal_review' then
    raise exception 'Claim % is decided step by step only while it is in internal review.', v_claim.claim_number
      using errcode = 'check_violation';
  end if;

  select array_agg(step::text) into v_done from qs_claim_approvals
  where claim_id = new.claim_id and decision = 'approved' and id is distinct from new.id;
  new.approver_role := qs_check_chain_decision(v_claim.project_id, 'qs_claim_approval', null, new.step::text,
    new.decision, v_done, 'claim ' || v_claim.claim_number);
  return new;
end $$;

-- VO approvals: R6 checks kept, chain checks added (steps by the VO's amount).
create or replace function public.qs_vo_approval_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare v_vo record; v_done text[];
begin
  select project_id, status, vo_number, total_amount, coalesce(submitted_by, created_by) as raised_by into v_vo
  from qs_variation_orders where id = new.vo_id;
  if not qs_lock_bypass() and v_vo.status in ('approved', 'implemented') then
    raise exception 'VO % is %; its approvals cannot change.', v_vo.vo_number, v_vo.status using errcode = 'check_violation';
  end if;
  if auth.uid() is null or qs_lock_bypass() then return new; end if;

  if new.user_id is null then new.user_id := auth.uid(); end if;
  if new.user_id <> auth.uid() then
    raise exception 'An approval decision is recorded under your own name.' using errcode = 'insufficient_privilege';
  end if;
  if new.decision = 'approved' and v_vo.raised_by = auth.uid() then
    raise exception 'You submitted VO %, so someone else must approve it (segregation of duties).', v_vo.vo_number
      using errcode = 'insufficient_privilege';
  end if;
  if new.decision <> 'pending' and v_vo.status <> 'submitted' then
    raise exception 'VO % is decided step by step only while it is submitted.', v_vo.vo_number
      using errcode = 'check_violation';
  end if;

  select array_agg(step::text) into v_done from qs_vo_approvals
  where vo_id = new.vo_id and decision = 'approved' and id is distinct from new.id;
  new.approver_role := qs_check_chain_decision(v_vo.project_id, 'qs_vo_approval', coalesce(v_vo.total_amount, 0),
    new.step::text, new.decision, v_done, 'VO ' || v_vo.vo_number);
  return new;
end $$;

-- A chain is complete when every applicable step has an approved row.
create or replace function public.qs_chain_complete(p_chain jsonb, p_done text[])
returns boolean
language sql
immutable
set search_path = ''
as $$
  select not exists (
    select 1 from jsonb_array_elements(p_chain) s
    where not (s ->> 'step' = any (coalesce(p_done, '{}')))
  );
$$;

-- VO → approved: R6 kept (submitter cannot approve), plus every chain step approved.
create or replace function public.qs_vo_approve_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare v_done text[];
begin
  if auth.uid() is null or new.status is not distinct from old.status then return new; end if;
  if new.status = 'implemented' and old.status <> 'approved' and not qs_lock_bypass() then
    raise exception 'VO % must be approved before it is implemented.', old.vo_number using errcode = 'check_violation';
  end if;
  if new.status <> 'approved' then return new; end if;
  if coalesce(old.submitted_by, old.created_by) = auth.uid() then
    raise exception 'You submitted VO %, so someone else must approve it (segregation of duties).', old.vo_number
      using errcode = 'insufficient_privilege';
  end if;
  if not qs_lock_bypass() then
    select array_agg(step::text) into v_done from qs_vo_approvals where vo_id = new.id and decision = 'approved';
    if not qs_chain_complete(qs_chain_for_amount(qs_approval_chain_config(new.project_id, 'qs_vo_approval'),
                                                 coalesce(new.total_amount, 0)), v_done) then
      raise exception 'VO % needs every step of its approval chain approved first.', old.vo_number
        using errcode = 'check_violation';
    end if;
  end if;
  new.approved_by := auth.uid();
  return new;
end $$;

-- Claim leaves the internal stage (pm_endorsed, or straight to submitted and beyond): every chain step approved.
create or replace function public.qs_claim_endorse_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare v_done text[];
begin
  if auth.uid() is null or qs_lock_bypass()
     or old.status not in ('draft', 'internal_review', 'rejected')
     or new.status not in ('pm_endorsed', 'submitted', 'client_reviewed', 'certified', 'paid') then
    return new;
  end if;
  select array_agg(step::text) into v_done from qs_claim_approvals where claim_id = new.id and decision = 'approved';
  if not qs_chain_complete(qs_approval_chain_config(new.project_id, 'qs_claim_approval'), v_done) then
    raise exception 'Claim % needs every step of its approval chain approved first.', old.claim_number
      using errcode = 'check_violation';
  end if;
  return new;
end $$;

drop trigger if exists trg_qs_progress_claims_endorse on public.qs_progress_claims;
create trigger trg_qs_progress_claims_endorse
  before update of status on public.qs_progress_claims
  for each row execute function public.qs_claim_endorse_guard();

-- Tender bid approvals: recorded under your own name, by a role the step allows.
create or replace function public.tender_bid_approval_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or qs_lock_bypass() then return new; end if;
  if new.user_id is null then new.user_id := auth.uid(); end if;
  if new.user_id <> auth.uid() then
    raise exception 'An approval decision is recorded under your own name.' using errcode = 'insufficient_privilege';
  end if;
  perform qs_check_chain_decision(qs_tender_project(new.tender_id), 'tender_bid_approval', null, new.step,
    new.decision, null, 'this bid');
  return new;
end $$;

drop trigger if exists trg_tender_bid_approvals_guard on public.tender_bid_approvals;
create trigger trg_tender_bid_approvals_guard
  before insert or update on public.tender_bid_approvals
  for each row execute function public.tender_bid_approval_guard();
