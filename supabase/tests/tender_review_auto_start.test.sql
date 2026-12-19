-- 20261219170000: a finding starts its discipline's technical review (tender_technical_start_review).
--   docker exec -i supabase_db_dcos-system psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/tender_review_auto_start.test.sql
-- One transaction, rolled back. "ALL TENDER REVIEW AUTO START TESTS PASSED" means success.

begin;
do $$
declare
  v_tender uuid := (select tender_id from public.tender_workstreams group by 1 having count(*) = 13 limit 1);
  v_item uuid;
  function_ok boolean;
begin
  if v_tender is null then raise exception 'needs a tender with workstreams'; end if;
  update public.tender_workstreams set status = 'not_started', required = code <> 'technical_bim' where tender_id = v_tender;

  insert into public.tender_technical_items (tender_id, discipline, item_type, description) values (v_tender, 'STR', 'scope', 't') returning id into v_item;
  select bool_and(status = case code when 'technical_str' then 'in_progress' else 'not_started' end) into function_ok
    from public.tender_workstreams where tender_id = v_tender;
  if function_ok is not true then raise exception 'TEST FAILED [only the STR review starts]'; end if;

  update public.tender_workstreams set status = 'completed' where tender_id = v_tender and code = 'technical_str';
  insert into public.tender_technical_items (tender_id, discipline, item_type, description)
    values (v_tender, 'STR', 'scope', 't'), (v_tender, 'BIM', 'scope', 't'), (v_tender, 'CIV', 'scope', 't'), (v_tender, 'GEN', 'scope', 't');
  select bool_and(status = case code when 'technical_str' then 'completed' else 'not_started' end) into function_ok
    from public.tender_workstreams where tender_id = v_tender;
  if function_ok is not true then raise exception 'TEST FAILED [completed stays; not required, CIV and GEN start nothing]'; end if;

  update public.tender_technical_items set discipline = 'MEP' where id = v_item;
  if (select status from public.tender_workstreams where tender_id = v_tender and code = 'technical_mep') <> 'in_progress' then
    raise exception 'TEST FAILED [moving a finding starts the new discipline]'; end if;
  raise notice 'ALL TENDER REVIEW AUTO START TESTS PASSED';
end $$;
rollback;
