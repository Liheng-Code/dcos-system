-- G8 (20261216150000): award a tender in place in one transaction (qs_award_tender).
--   docker exec -i supabase_db_dcos-system psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/qs_award_tender.test.sql
-- One transaction, rolled back. "ALL QS AWARD TESTS PASSED" means success.
-- Borrows the tender with the most BOQ lines that has not been carried over, and an admin user.

begin;

create temp table t_ctx (k text primary key, v uuid) on commit drop;
grant all on t_ctx to public;

create or replace function pg_temp.ctx(p text) returns uuid language sql as $$ select v from t_ctx where k = p $$;
create or replace function pg_temp.ok(p_cond boolean, p_label text) returns void language plpgsql as $$
begin
  if p_cond is not true then raise exception 'TEST FAILED [%]', p_label; end if;
  raise notice 'ok   %', p_label;
end $$;
create or replace function pg_temp.raises(p_sql text, p_code text) returns boolean language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    return sqlerrm like p_code || ':%';
  end;
  return false;
end $$;

-- Fixture: a tender with BOQ lines, not yet carried over; a second tender for the wrong-project case.
insert into t_ctx
select 'tender', t.id from tender_register t
  join project_precontract_details d on d.project_id = t.project_id
 where not exists (select 1 from qs_contract_snapshots s where s.tender_id = t.id)
   and not exists (select 1 from qs_boq_items i join tender_boq_items b on b.id = i.source_tender_boq_item_id where b.tender_id = t.id)
 order by (select count(*) from tender_boq_items b where b.tender_id = t.id) desc
 limit 1;
insert into t_ctx select 'project', project_id from tender_register where id = pg_temp.ctx('tender');
insert into t_ctx select 'other_tender', id from tender_register where project_id <> pg_temp.ctx('project') limit 1;
insert into t_ctx select 'admin', p.id from profiles p where p.role = 'admin' order by p.created_at limit 1;

select pg_temp.ok((select count(*) from tender_boq_items where tender_id = pg_temp.ctx('tender')) > 0, 'fixture: a tender with BOQ lines');

set local dcos.tender_unlock = 'on';
update project_precontract_details set tender_stage = 'submitted', award_status = 'submitted'
 where project_id = pg_temp.ctx('project');
update projects set project_type = 'tender' where id = pg_temp.ctx('project');

select set_config('request.jwt.claims', jsonb_build_object('sub', pg_temp.ctx('admin')::text, 'role', 'authenticated')::text, true);
set local role authenticated;

-- 1. Failure part-way changes nothing.
select pg_temp.ok(pg_temp.raises(format(
  $q$select qs_award_tender(%L, %L, 'submitted', current_date, 1, '{"head_contract":{"contract_no":"  "}}')$q$,
  pg_temp.ctx('project'), pg_temp.ctx('tender')), 'AWARD_CONTRACT'), 'blank head contract number is refused');
select pg_temp.ok(
  (select project_type from projects where id = pg_temp.ctx('project')) = 'tender'
  and (select tender_stage from project_precontract_details where project_id = pg_temp.ctx('project')) = 'submitted'
  and not exists (select 1 from qs_contract_snapshots where tender_id = pg_temp.ctx('tender')),
  'a failed award leaves the tender, project and contract data unchanged');

-- 2. Guards.
select pg_temp.ok(pg_temp.raises(format(
  $q$select qs_award_tender(%L, %L, 'awaiting_result', current_date, 1, '{}')$q$,
  pg_temp.ctx('project'), pg_temp.ctx('tender')), 'AWARD_STALE'), 'stage moved by someone else is refused');
select pg_temp.ok(pg_temp.raises(format(
  $q$select qs_award_tender(%L, %L, 'tendering', current_date, 1, '{}')$q$,
  pg_temp.ctx('project'), pg_temp.ctx('tender')), 'AWARD_STAGE'), 'award from Tendering is refused');
select pg_temp.ok(pg_temp.raises(format(
  $q$select qs_award_tender(%L, %L, 'submitted', current_date, 1, '{}')$q$,
  pg_temp.ctx('project'), pg_temp.ctx('other_tender')), 'AWARD_TENDER'), 'a tender from another project is refused');

-- 3. Full award.
insert into t_ctx select 'result_boq', (qs_award_tender(pg_temp.ctx('project'), pg_temp.ctx('tender'), 'submitted', current_date, 1000,
  '{"head_contract":{"contract_no":"HC-G8-TEST","title":"G8","party_name":"Client","currency":"USD"}}') ->> 'boq_id')::uuid;

select pg_temp.ok((select project_type from projects where id = pg_temp.ctx('project')) = 'awarded', 'project is post-contract');
select pg_temp.ok((select tender_stage from project_precontract_details where project_id = pg_temp.ctx('project')) = 'awarded', 'tender stage is awarded');
select pg_temp.ok(
  (select count(*) from qs_boq_items i join tender_boq_items t on t.id = i.source_tender_boq_item_id where t.tender_id = pg_temp.ctx('tender'))
  = (select count(*) from tender_boq_items where tender_id = pg_temp.ctx('tender')),
  'every tender BOQ line is carried, with its source link');
select pg_temp.ok(not exists (
  select 1 from qs_boq_items i join tender_boq_items t on t.id = i.source_tender_boq_item_id
   where t.tender_id = pg_temp.ctx('tender')
     and ((t.wbs_node_id is not null and i.wbs_node_id is distinct from t.wbs_node_id)
       or i.budget_code_id is distinct from t.budget_code_id
       or i.dwl_work_item_id is distinct from t.dwl_work_item_id
       or i.quantity is distinct from t.quantity or i.unit_rate is distinct from t.unit_rate
       or i.baseline_status <> 'locked')), 'node, budget code, work item, quantity and rate carried; lines locked');
select pg_temp.ok((select status from qs_boq where id = pg_temp.ctx('result_boq')) = 'locked'
  and not exists (select 1 from qs_boq_sections where boq_id = pg_temp.ctx('result_boq') and baseline_status <> 'locked'),
  'contract BOQ header and sections are locked');
select pg_temp.ok(
  (select count(*) from qs_boq_items i join qs_boq_sections s on s.id = i.boq_section_id join qs_boq b on b.id = s.boq_id
    where b.project_id = pg_temp.ctx('project') and b.boq_type = 'preliminary' and b.title = 'Tender Preliminaries Baseline')
  = (select count(*) from tender_preliminaries_items where tender_id = pg_temp.ctx('tender')), 'preliminaries carried');
select pg_temp.ok(exists (select 1 from contract_register where project_id = pg_temp.ctx('project') and contract_no = 'HC-G8-TEST' and status = 'draft'),
  'draft head contract created');
select pg_temp.ok(coalesce(current_setting('dcos.qs_unlock', true), '') <> 'on', 'QS lock bypass is switched off again');

-- 4. Once only.
select pg_temp.ok(pg_temp.raises(format(
  $q$select qs_award_tender(%L, %L, 'submitted', current_date, 1, '{}')$q$,
  pg_temp.ctx('project'), pg_temp.ctx('tender')), 'AWARD_DONE'), 'a second award is refused');

do $$ begin raise notice 'ALL QS AWARD TESTS PASSED'; end $$;
rollback;
