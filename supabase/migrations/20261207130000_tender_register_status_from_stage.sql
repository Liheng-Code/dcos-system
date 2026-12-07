-- ADR-QS-001 D3: the project lifecycle stage drives the Tender Register status.
--
-- project_precontract_details.tender_stage (owned by apps/web/lib/qs/tender-lifecycle.ts,
-- and also moved by database functions such as the addendum re-open in tender_gates) is
-- the master. tender_register.status had drifted (awarded tenders still showed 'draft').
-- A trigger keeps the linked register row in step on every stage change, whatever
-- moved it; a one-off backfill fixes the rows that already disagree.
--
-- A tender register with no linked project keeps its own status.
-- Additive only: a function, a trigger and a data backfill.

create or replace function public.tender_register_status_for_stage(p_stage text)
returns text
language sql
immutable
as $$
  select case p_stage
    when 'opportunity'     then 'draft'
    when 'review'          then 'draft'
    when 'go_no_go'        then 'draft'
    when 'tendering'       then 'submission'
    when 'internal_review' then 'submission'
    when 'approval'        then 'submission'
    when 'submitted'       then 'evaluation'
    when 'awaiting_result' then 'evaluation'
    when 'awarded'         then 'awarded'
    when 'unsuccessful'    then 'closed'
    when 'closed'          then 'closed'
  end;
$$;

comment on function public.tender_register_status_for_stage(text) is
  'ADR-QS-001 D3: maps project_precontract_details.tender_stage to tender_register.status.';

-- security definer: the stage may be moved by a user who can edit the project but not the
-- register row; the register status must still follow.
create or replace function public.sync_tender_register_status()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status text := public.tender_register_status_for_stage(new.tender_stage);
begin
  if new.tender_register_id is not null and v_status is not null then
    update public.tender_register
    set status = v_status
    where id = new.tender_register_id
      and status is distinct from v_status;
  end if;
  return new;
end;
$$;

drop trigger if exists precontract_sync_tender_register_status on public.project_precontract_details;
create trigger precontract_sync_tender_register_status
  after insert or update of tender_stage, tender_register_id on public.project_precontract_details
  for each row execute function public.sync_tender_register_status();

-- One-off backfill of the rows that already disagree.
update public.tender_register r
set status = public.tender_register_status_for_stage(d.tender_stage)
from public.project_precontract_details d
where d.tender_register_id = r.id
  and public.tender_register_status_for_stage(d.tender_stage) is not null
  and r.status is distinct from public.tender_register_status_for_stage(d.tender_stage);
