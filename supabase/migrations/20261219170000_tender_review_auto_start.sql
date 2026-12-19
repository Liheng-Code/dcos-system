-- Technical review: adding a finding starts that discipline's review (Not started -> In progress). Completed stays a
-- person's decision. Done here because a reviewer may add findings without the right to edit workstreams. Additive.

create or replace function public.tender_technical_start_review()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.tender_workstreams
     set status = 'in_progress', updated_at = now()
   where tender_id = new.tender_id
     and code = 'technical_' || lower(new.discipline)
     and required
     and status = 'not_started';
  return null;
end;
$$;

revoke all on function public.tender_technical_start_review() from public, anon, authenticated;

drop trigger if exists tender_technical_start_review on public.tender_technical_items;
create trigger tender_technical_start_review
  after insert or update of discipline on public.tender_technical_items
  for each row execute function public.tender_technical_start_review();

-- Reviews that already have findings, on tenders still being prepared.
update public.tender_workstreams w
   set status = 'in_progress', updated_at = now()
 where w.required and w.status = 'not_started'
   and exists (select 1 from public.tender_technical_items i
                where i.tender_id = w.tender_id and w.code = 'technical_' || lower(i.discipline))
   and exists (select 1 from public.tender_register t
                 join public.project_precontract_details d on d.project_id = t.project_id
                where t.id = w.tender_id and d.tender_stage = 'tendering');
