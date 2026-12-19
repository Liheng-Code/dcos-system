-- Project and tender status changes are checked by the database (plan 02-01-01-24, phase L1, security part).
--
-- Before this, the update policies on projects and project_precontract_details were open to every signed-in
-- user, so the Go / No-Go, bid approval, submission and award gates on screen could be skipped with a direct
-- request. These triggers apply the same rules the screens use. The policies themselves are unchanged: other
-- project fields (progress, data date, site area, cover photo...) are still written by many roles.
--
-- Not checked: server work without a signed-in user (migrations, service role) and writes made by other
-- triggers (an addendum returns the tender to Tendering; deleting a project removes its tender details).
-- Additive: no column, policy or row of project data is changed.

-- ---------------------------------------------------------------------------------------------------------------
-- 1. Permission: who may change the status of a project. The project's own manager always may.
-- ---------------------------------------------------------------------------------------------------------------
insert into public.role_permissions (role_code, module, action, view, edit, scope)
select r.code, 'project', 'project_status', true, true, case when r.code = 'L3' then 'project' else 'company' end
from public.roles r
where r.code in ('L0', 'L1', 'L2', 'L3', 'PFM')
on conflict (role_code, module, action) do nothing;

create or replace function public.project_can_change_status(p_project_id uuid, p_project_type text, p_manager_id uuid)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select auth.uid() is not null and (
    coalesce(p_manager_id = auth.uid(), false)
    or has_permission('project', 'project_status', 'edit')
    or qs_has_project_permission('project', 'project_status', 'edit', p_project_id)
    -- Holding or archiving an opportunity needs the tender register, as on the tender page.
    or (p_project_type = 'tender' and qs_can(p_project_id, 'tender', 'tender_register', 'edit'))
  );
$$;
revoke all on function public.project_can_change_status(uuid, text, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- 2. projects: status, type and manager.
-- ---------------------------------------------------------------------------------------------------------------
create or replace function public.project_status_guard()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if auth.uid() is null or pg_trigger_depth() > 1 then return new; end if;

  if tg_op = 'INSERT' then
    if new.project_status is distinct from 'draft'
       and not has_permission('project', 'project_status', 'edit') then
      raise exception 'A new project starts as Draft.' using errcode = '42501';
    end if;
    return new;
  end if;

  if new.project_type is distinct from old.project_type then
    -- Only an award changes the type (qs_award_tender moves the tender to Awarded first).
    if not (old.project_type = 'tender' and new.project_type = 'awarded'
            and exists (select 1 from project_precontract_details d
                        where d.project_id = old.id and d.tender_stage = 'awarded')
            and (qs_can(old.id, 'tender', 'tender_lifecycle', 'submit') or can_award_tender(auth.uid()))) then
      raise exception 'A project becomes post-contract only by awarding its tender.' using errcode = '42501';
    end if;
  end if;

  if new.project_status is distinct from old.project_status
     and not project_can_change_status(old.id, old.project_type, old.project_manager_id) then
    raise exception 'You do not have permission to change the status of this project.' using errcode = '42501';
  end if;

  -- The manager may change the status, so naming the manager needs the same right.
  if new.project_manager_id is distinct from old.project_manager_id
     and not project_can_change_status(old.id, old.project_type, old.project_manager_id) then
    raise exception 'You do not have permission to change the manager of this project.' using errcode = '42501';
  end if;

  return new;
end;
$$;
revoke all on function public.project_status_guard() from public, anon, authenticated;

drop trigger if exists project_status_guard on public.projects;
create trigger project_status_guard
  before insert or update of project_status, project_type, project_manager_id on public.projects
  for each row execute function public.project_status_guard();

-- ---------------------------------------------------------------------------------------------------------------
-- 3. project_precontract_details: the tender stage and the records each gate depends on.
--    The allowed moves are the ones in lib/qs/tender-lifecycle.ts (TRANSITIONS and MOVE_BACK_PATH).
-- ---------------------------------------------------------------------------------------------------------------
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
                       new.submitted_bid_summary_id, new.award_date) > 0 then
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

    -- 3a. Is this move allowed at all?
    if not v_is_back and not coalesce(new.tender_stage = any (case old.tender_stage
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

  -- 3c. The records behind the gates, so a gate cannot be prepared by hand.
  if (new.go_no_go_decision, new.go_no_go_date, new.go_no_go_by)
     is distinct from (old.go_no_go_decision, old.go_no_go_date, old.go_no_go_by) then
    if v_is_back and num_nonnulls(new.go_no_go_decision, new.go_no_go_date, new.go_no_go_by) = 0 then
      null; -- a move back withdraws the decision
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
revoke all on function public.tender_stage_guard() from public, anon, authenticated;

drop trigger if exists tender_stage_guard on public.project_precontract_details;
create trigger tender_stage_guard
  before insert or update or delete on public.project_precontract_details
  for each row execute function public.tender_stage_guard();
