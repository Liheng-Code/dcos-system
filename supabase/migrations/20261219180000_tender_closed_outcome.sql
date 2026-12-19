-- A closed tender keeps its outcome, and can be reopened.
--
--   * closed_outcome says why a tender was closed: no_go, withdrawn, client_cancelled, expired or bid_rejected (by
--     management at Bid Approval). The Projects list shows it, e.g. "Closed · No-Go". Null means it was not recorded.
--   * tender_reopen brings a closed tender back to Go / No-Go, with a reason, by someone who may decide Go / No-Go.
--     The old decision, outcome and closing reason are cleared (the audit log keeps them); scores, rationale and
--     everything prepared stay.
-- tender_stage_guard is the one from 20261219120000 plus these two rules. Additive: one nullable column, one function.

alter table public.project_precontract_details add column if not exists closed_outcome text
  constraint project_precontract_closed_outcome_check
  check (closed_outcome in ('no_go', 'withdrawn', 'client_cancelled', 'expired', 'bid_rejected'));
comment on column public.project_precontract_details.closed_outcome is
  'Why the tender was closed; set with tender_stage = closed, cleared when it is reopened.';

-- Tenders closed before this: the two outcomes that can be told from the records.
update public.project_precontract_details
   set closed_outcome = case when go_no_go_decision = 'no_go' then 'no_go' else 'bid_rejected' end
 where tender_stage = 'closed' and closed_outcome is null
   and (go_no_go_decision = 'no_go' or closed_reason like 'Bid rejected at management approval:%');

create or replace function public.tender_stage_guard()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_uid       uuid := auth.uid();
  v_back      text[] := array['opportunity', 'review', 'go_no_go', 'tendering'];
  v_project   uuid;
  v_lifecycle boolean;
  v_go        boolean;
  v_moved     boolean;
  v_is_back   boolean := false;
  v_reopen    boolean := false;
  v_reviews   int;
  v_mgmt      boolean;
begin
  if v_uid is null or pg_trigger_depth() > 1 then
    return case when tg_op = 'DELETE' then old else new end;
  end if;

  if tg_op = 'DELETE' then
    if not is_admin(v_uid) then
      raise exception 'Tender details cannot be deleted.' using errcode = '42501';
    end if;
    return old;
  end if;

  -- The stage drives the status of the linked register entry, so it must be this project's own entry.
  if new.tender_register_id is not null
     and (tg_op = 'INSERT' or new.tender_register_id is distinct from old.tender_register_id)
     and not exists (select 1 from tender_register r where r.id = new.tender_register_id and r.project_id = new.project_id) then
    raise exception 'The tender register entry belongs to another project.' using errcode = '42501';
  end if;

  if tg_op = 'INSERT' then
    if new.tender_stage <> 'opportunity' or coalesce(new.award_status, 'pending') <> 'pending'
       or coalesce(new.approval_round, 0) <> 0
       or num_nonnulls(new.go_no_go_decision, new.go_no_go_date, new.go_no_go_by, new.bid_approved_at,
                       new.approved_bid_summary_id, new.review_bid_summary_id, new.submitted_at, new.submitted_by,
                       new.submitted_bid_summary_id, new.award_date, new.closed_outcome) > 0 then
      raise exception 'A new tender starts at Opportunity.' using errcode = '42501';
    end if;
    return new;
  end if;

  v_project   := old.project_id;
  v_lifecycle := qs_can(v_project, 'tender', 'tender_lifecycle', 'submit');
  v_go        := qs_can(v_project, 'tender', 'tender_go_no_go', 'approve');
  v_moved     := new.tender_stage is distinct from old.tender_stage;

  if new.project_id is distinct from old.project_id then
    raise exception 'Tender details cannot be moved to another project.' using errcode = '42501';
  end if;

  -- The price lock follows the linked tender, so the link is fixed once the price is under review.
  if new.tender_register_id is distinct from old.tender_register_id and old.tender_register_id is not null
     and not (old.tender_stage = any (v_back) and qs_can(v_project, 'tender', 'tender_register', 'edit')) then
    raise exception 'The linked tender cannot be changed.' using errcode = '42501';
  end if;

  if v_moved then
    v_is_back := coalesce(array_position(v_back, new.tender_stage) < array_position(v_back, old.tender_stage), false);

    -- A closed tender is reopened at Go / No-Go only (tender_reopen gives the reason).
    v_reopen  := old.tender_stage = 'closed' and new.tender_stage = 'go_no_go';

    -- 3a. Is this move allowed at all?
    if not v_is_back and not v_reopen and not coalesce(new.tender_stage = any (case old.tender_stage
         when 'opportunity'     then array['review', 'closed']
         when 'review'          then array['go_no_go', 'closed']
         when 'go_no_go'        then array['tendering', 'closed']
         when 'tendering'       then array['internal_review', 'closed']
         when 'internal_review' then array['tendering', 'approval', 'closed']
         when 'approval'        then array['tendering', 'submitted', 'closed']
         when 'submitted'       then array['awaiting_result', 'awarded', 'unsuccessful']
         when 'awaiting_result' then array['awarded', 'unsuccessful']
         else array[]::text[] end), false) then
      raise exception 'A tender cannot move from % to %.', replace(old.tender_stage, '_', ' '), replace(new.tender_stage, '_', ' ')
        using errcode = '42501';
    end if;

    -- 3b. May this person make it, and is the gate met?
    select count(*) filter (where a.step in ('technical', 'commercial', 'price') and a.decision = 'approved'),
           coalesce(bool_or(a.step = 'management' and a.decision = 'approved'
                            and a.bid_summary_id is not distinct from old.approved_bid_summary_id), false)
      into v_reviews, v_mgmt
      from tender_bid_approvals a
     where a.tender_id = old.tender_register_id and a.round = old.approval_round;

    if v_is_back then
      if not (case when old.tender_stage = 'tendering' then v_go else v_lifecycle end) then
        raise exception 'You do not have permission to move this tender back.' using errcode = '42501';
      end if;

    elsif v_reopen then
      if not v_go then
        raise exception 'Reopening a tender needs someone who may decide Go / No-Go.' using errcode = '42501';
      end if;
      if coalesce(btrim(current_setting('dcos.audit_reason', true)), '') = '' then
        raise exception 'A reason is required to reopen the tender.' using errcode = '42501';
      end if;

    elsif old.tender_stage = 'go_no_go' and new.tender_stage = 'tendering' then
      if not v_go or new.go_no_go_decision is distinct from 'go' then
        raise exception 'Tendering needs a Go decision by someone who may decide it.' using errcode = '42501';
      end if;

    elsif new.tender_stage = 'closed' then
      if coalesce(btrim(new.closed_reason), '') = '' then
        raise exception 'A reason is required to close the tender.' using errcode = '42501';
      end if;
      if not (v_lifecycle
              or (old.tender_stage = 'go_no_go' and v_go)
              or (old.tender_stage = 'approval' and exists (
                    select 1 from tender_bid_approvals a
                     where a.tender_id = old.tender_register_id and a.round = old.approval_round
                       and a.step = 'management' and a.decision = 'rejected' and a.user_id = v_uid))) then
        raise exception 'You do not have permission to close this tender.' using errcode = '42501';
      end if;
      -- The outcome of a No-Go follows the decision, whoever sends the request.
      if new.go_no_go_decision = 'no_go' then
        new.closed_outcome := 'no_go';
      elsif new.closed_outcome = 'no_go' then
        raise exception 'A No-Go is recorded at the Go / No-Go step.' using errcode = '42501';
      end if;

    elsif old.tender_stage in ('internal_review', 'approval') and new.tender_stage = 'tendering' then
      if not (v_lifecycle or exists (
                select 1 from tender_bid_approvals a
                 where a.tender_id = old.tender_register_id and a.round = old.approval_round
                   and a.decision = 'returned' and a.user_id = v_uid)) then
        raise exception 'You do not have permission to return this tender.' using errcode = '42501';
      end if;

    elsif new.tender_stage = 'approval' then
      if v_reviews < 3 then
        raise exception 'The technical, commercial and price reviews must all be approved first.' using errcode = '42501';
      end if;
      if not (v_lifecycle or qs_can(v_project, 'tender', 'tender_bid_approval', 'approve')) then
        raise exception 'You do not have permission to move this tender.' using errcode = '42501';
      end if;

    elsif new.tender_stage = 'submitted' then
      if not v_lifecycle then
        raise exception 'You do not have permission to submit this tender.' using errcode = '42501';
      end if;
      if old.bid_approved_at is null or not v_mgmt then
        raise exception 'The bid must be approved by management before it is submitted.' using errcode = '42501';
      end if;
      if new.submitted_at is null or new.submitted_by is distinct from v_uid
         or new.submitted_bid_summary_id is distinct from old.approved_bid_summary_id then
        raise exception 'Record the submission of the approved bid under your own name.' using errcode = '42501';
      end if;

    elsif new.tender_stage = 'awarded' then
      if not (v_lifecycle or can_award_tender(v_uid)) then
        raise exception 'You do not have permission to award this tender.' using errcode = '42501';
      end if;

    elsif not v_lifecycle then
      raise exception 'You do not have permission to move this tender.' using errcode = '42501';
    end if;

    -- The legacy column always follows the stage.
    new.award_status := case new.tender_stage
      when 'submitted' then 'submitted' when 'awaiting_result' then 'submitted'
      when 'awarded' then 'awarded' when 'unsuccessful' then 'lost' when 'closed' then 'cancelled'
      else 'pending' end;
  elsif new.award_status is distinct from old.award_status then
    raise exception 'The award status follows the tender stage.' using errcode = '42501';
  end if;

  if new.closed_outcome is distinct from old.closed_outcome
     and not (v_moved and new.tender_stage = 'closed') and not (v_reopen and new.closed_outcome is null) then
    raise exception 'The outcome is recorded only when the tender is closed.' using errcode = '42501';
  end if;

  -- 3c. The records behind the gates, so a gate cannot be prepared by hand.
  if (new.go_no_go_decision, new.go_no_go_date, new.go_no_go_by)
     is distinct from (old.go_no_go_decision, old.go_no_go_date, old.go_no_go_by) then
    if (v_is_back or v_reopen) and num_nonnulls(new.go_no_go_decision, new.go_no_go_date, new.go_no_go_by) = 0 then
      null; -- a move back or a reopening withdraws the decision
    elsif not v_go or old.tender_stage <> 'go_no_go' or new.go_no_go_by is distinct from v_uid then
      raise exception 'The Go / No-Go decision is recorded at that step, by the person who decides it.' using errcode = '42501';
    end if;
  end if;

  if (new.approval_round, new.review_bid_summary_id) is distinct from (old.approval_round, old.review_bid_summary_id)
     and not (v_moved and old.tender_stage = 'tendering' and new.tender_stage = 'internal_review'
              and new.approval_round = coalesce(old.approval_round, 0) + 1) then
    raise exception 'A new approval round starts only with a new internal review.' using errcode = '42501';
  end if;
  if v_moved and new.tender_stage = 'internal_review' and new.approval_round is not distinct from old.approval_round then
    raise exception 'An internal review needs a new approval round.' using errcode = '42501';
  end if;

  if (new.bid_approved_at, new.approved_bid_summary_id) is distinct from (old.bid_approved_at, old.approved_bid_summary_id) then
    if num_nonnulls(new.bid_approved_at, new.approved_bid_summary_id) = 0 then
      if not (v_moved and new.tender_stage = 'internal_review') then
        raise exception 'The bid approval is cleared only by a new internal review.' using errcode = '42501';
      end if;
    elsif v_moved or old.tender_stage <> 'approval'
          or new.approved_bid_summary_id is distinct from old.review_bid_summary_id
          or not exists (select 1 from tender_bid_approvals a
                          where a.tender_id = old.tender_register_id and a.round = old.approval_round
                            and a.step = 'management' and a.decision = 'approved'
                            and a.bid_summary_id = new.approved_bid_summary_id) then
      raise exception 'The bid is approved only by the management approval step.' using errcode = '42501';
    end if;
  end if;

  if (new.submitted_at, new.submitted_by, new.submission_method, new.submission_reference, new.submitted_bid_summary_id)
     is distinct from (old.submitted_at, old.submitted_by, old.submission_method, old.submission_reference, old.submitted_bid_summary_id)
     and not (v_moved and new.tender_stage = 'submitted') then
    raise exception 'The submission record cannot be changed.' using errcode = '42501';
  end if;

  if new.bid_price is distinct from old.bid_price
     and old.tender_stage in ('submitted', 'awaiting_result', 'awarded', 'unsuccessful', 'closed') then
    raise exception 'The bid price is frozen after submission.' using errcode = '42501';
  end if;

  if new.award_date is distinct from old.award_date and not (v_moved and new.tender_stage = 'awarded') then
    raise exception 'The award date is recorded only with the award.' using errcode = '42501';
  end if;

  return new;
end;
$$;

create or replace function public.tender_reopen(p_project_id uuid, p_reason text)
returns void
language plpgsql
security invoker
set search_path to 'public'
as $$
declare
  v_rows int;
begin
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'REOPEN_REASON: give a reason for reopening the tender' using errcode = 'P0001';
  end if;
  if qs_can(p_project_id, 'tender', 'tender_go_no_go', 'approve') is not true then
    raise exception 'REOPEN_DENIED: only someone who may decide Go / No-Go can reopen a tender' using errcode = 'P0001';
  end if;

  perform set_config('dcos.audit_reason', btrim(p_reason), true);

  update project_precontract_details
     set tender_stage      = 'go_no_go',
         award_status      = 'pending',
         go_no_go_decision = null,
         go_no_go_date     = null,
         go_no_go_by       = null,
         closed_outcome    = null,
         closed_reason     = null,
         stage_changed_at  = now(),
         updated_at        = now()
   where project_id = p_project_id
     and tender_stage = 'closed';
  get diagnostics v_rows = row_count;

  perform set_config('dcos.audit_reason', '', true);

  if v_rows = 0 then
    raise exception 'REOPEN_CHANGED: this tender is not closed any more. Reload and try again.' using errcode = 'P0001';
  end if;
end;
$$;

comment on function public.tender_reopen(uuid, text) is
  'Reopens a closed tender at Go / No-Go, with a reason, by someone who may decide Go / No-Go.';

revoke all on function public.tender_reopen(uuid, text) from public, anon;
grant execute on function public.tender_reopen(uuid, text) to authenticated;

notify pgrst, 'reload schema';
