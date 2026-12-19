-- Tender status: step back to an earlier stage before the bid goes to Internal Review.
--
-- Until now Opportunity → Review → Go / No-Go → Tendering only ran forward, so a stage started or a
-- Go recorded by mistake could not be corrected. tender_move_back moves the tender to an earlier stage
-- in one step, with a reason:
--   * from Review, Go / No-Go or Tendering only. From Internal Review and Approval the way back stays
--     "Return to Tendering" on the Bid Approval step (tender_gates), so the approval chain is not bypassed;
--     submitted and finished tenders stay frozen.
--   * leaving Tendering withdraws the Go decision (it can be decided again), so it needs the right to
--     decide Go / No-Go; the other moves need the right to move the tender on.
--   * the scores, the rationale and everything prepared so far (BOQ, workstreams, checklists) are kept.
--
-- The table joins the central audit log, so every stage move and decision is kept with who, when and,
-- for a move back, the reason.
-- Additive: one function and one audit trigger. SECURITY INVOKER: the caller's own access rules apply.

select public.audit_enable('public.project_precontract_details'::regclass);

create or replace function public.tender_move_back(
  p_project_id uuid,
  p_from       text,
  p_to         text,
  p_reason     text
)
returns void
language plpgsql
security invoker
set search_path to 'public'
as $$
declare
  v_path    text[] := array['opportunity', 'review', 'go_no_go', 'tendering'];
  v_from    int := array_position(v_path, p_from);
  v_to      int := array_position(v_path, p_to);
  v_allowed boolean;
  v_rows    int;
begin
  if v_from is null or v_to is null or v_to >= v_from then
    raise exception 'MOVE_STAGE: a tender cannot move back from % to %', replace(p_from, '_', ' '), replace(p_to, '_', ' ')
      using errcode = 'P0001';
  end if;
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'MOVE_REASON: give a reason for moving the tender back' using errcode = 'P0001';
  end if;

  v_allowed := case when p_from = 'tendering'
    then public.has_permission('tender', 'tender_go_no_go', 'approve')
    else public.has_permission('tender', 'tender_lifecycle', 'submit') end;
  if v_allowed is not true then
    raise exception 'MOVE_DENIED: your role cannot move this tender back' using errcode = 'P0001';
  end if;

  perform set_config('dcos.audit_reason', btrim(p_reason), true);

  update project_precontract_details
     set tender_stage      = p_to,
         award_status      = 'pending',
         go_no_go_decision = null,
         go_no_go_date     = null,
         go_no_go_by       = null,
         stage_changed_at  = now(),
         updated_at        = now()
   where project_id = p_project_id
     and tender_stage = p_from;
  get diagnostics v_rows = row_count;

  perform set_config('dcos.audit_reason', '', true);

  if v_rows = 0 then
    raise exception 'MOVE_CHANGED: this tender was updated by someone else. Reload and try again.' using errcode = 'P0001';
  end if;
end;
$$;

comment on function public.tender_move_back(uuid, text, text, text) is
  'Moves a tender back to an earlier stage before Internal Review, with a reason; leaving Tendering withdraws the Go decision.';

revoke all on function public.tender_move_back(uuid, text, text, text) from public, anon;
grant execute on function public.tender_move_back(uuid, text, text, text) to authenticated;
