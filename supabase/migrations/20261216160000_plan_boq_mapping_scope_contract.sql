-- G11 (core integration review 00-26-06-19): the BOQ to Programme page reported
-- "116 of 142 lines fully linked, 24 not linked" on PRJ-2026-004-PC, while every
-- contract line that should drive the programme was linked. The 24 "not linked"
-- lines were the project's old tender BOQ, which plan_boq_mapping_facts always
-- treated as in scope. Once a project has a contract (main works) BOQ, that BOQ
-- is the programme's BOQ; tender lines only appear if they are still mapped
-- (in_scope = false, "other BOQ"). Tender projects are unchanged.
-- Body otherwise identical to 20261102135540_planning_b_boq_mapping_integrity.sql.

CREATE OR REPLACE FUNCTION public.plan_boq_mapping_facts(p_project_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_out jsonb;
begin
  if not (public.is_project_member(p_project_id) and public.has_permission('planning', 'schedule', 'view')) then
    raise exception 'Not allowed to view this project''s programme' using errcode = '42501';
  end if;

  with tender as (
    -- The tender is the programme's BOQ only until a contract BOQ exists (G11): once the project has
    -- contract main-works lines, its tender lines are another BOQ (counted only if mapped).
    select id from public.tender_register
     where project_id = p_project_id and status <> 'cancelled'
       and not exists (
         select 1
           from public.qs_boq_items q
           join public.qs_boq_sections s on s.id = q.boq_section_id
           join public.qs_boq b on b.id = s.boq_id
          where q.project_id = p_project_id and b.boq_type = 'main_works')
     order by (status = 'awarded') desc, created_at desc, id desc
     limit 1
  ),
  prog as (
    select case when tender_boq_item_id is not null then 'tender_boq' else 'qs_boq' end as src,
           coalesce(tender_boq_item_id, qs_boq_item_id) as item_id,
           sum(share_pct) as share_pct, sum(quantity) as quantity, count(distinct task_id) as tasks
      from public.plan_task_boq_lines
     where project_id = p_project_id
     group by 1, 2
  ),
  lnk as (
    select boq_source as src, boq_item_id as item_id, metric_code,
           coalesce(metric_unit, boq_unit) as unit, sum(factor) as factor_sum, count(*) as nodes,
           array_agg(boq_quantity_at_link) as snapshots
      from public.plan_act_quantity_links
     where project_id = p_project_id
     group by 1, 2, 3, 4
  ),
  dir as (
    select case when w.tender_boq_item_id is not null then 'tender_boq' else 'qs_boq' end as src,
           coalesce(w.tender_boq_item_id, w.qs_boq_item_id) as item_id,
           sum(w.quantity) as quantity, count(*) as tasks, max(w.quantity_unit) as unit
      from public.plan_task_work w
     where w.project_id = p_project_id
       and w.quantity_source in ('boq', 'tender_boq')
       and coalesce(w.tender_boq_item_id, w.qs_boq_item_id) is not null
       and not exists (select 1 from public.plan_task_boq_lines b where b.task_id = w.task_id)
     group by 1, 2
  ),
  mapped as (
    select src, item_id from prog union select src, item_id from lnk union select src, item_id from dir
  ),
  lines as (
    -- in scope: the contract main-works BOQ, or the programme tender's lines while there is no contract BOQ
    select 'qs_boq'::text as src, q.id, true as in_scope
      from public.qs_boq_items q
      join public.qs_boq_sections s on s.id = q.boq_section_id
      join public.qs_boq b on b.id = s.boq_id
     where q.project_id = p_project_id and b.boq_type = 'main_works'
    union
    select 'tender_boq', t.id, true from public.tender_boq_items t where t.tender_id in (select id from tender)
    union
    -- mapped lines of other BOQs of the project still count (they may be mapped twice)
    select m.src, m.item_id, false from mapped m
  ),
  scoped as (
    select src, id, bool_or(in_scope) as in_scope from lines group by 1, 2
  ),
  item as (
    select s.src, s.id, s.in_scope, q.item_code, q.item_no, q.description, q.unit, q.quantity,
           q.building_code, q.level, q.dwl_work_item_id
      from scoped s join public.qs_boq_items q on q.id = s.id and q.project_id = p_project_id
     where s.src = 'qs_boq'
    union all
    select s.src, s.id, s.in_scope, t.item_code, null, t.description, t.unit, t.quantity,
           t.building_code, t.level, t.dwl_work_item_id
      from scoped s
      join public.tender_boq_items t on t.id = s.id
      join public.tender_register tr on tr.id = t.tender_id and tr.project_id = p_project_id
     where s.src = 'tender_boq'
  ),
  wi_share as (
    select mw.work_item_id, sum(mw.share_pct) as share_pct, count(*) as masters
      from public.plan_act_master_work_items mw
      join public.plan_act_masters m on m.id = mw.master_id
     where m.status not in ('superseded', 'archived')
       and mw.work_item_id in (select dwl_work_item_id from item where dwl_work_item_id is not null)
     group by 1
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'source', i.src, 'id', i.id, 'in_scope', i.in_scope,
           'ref', coalesce(i.item_code, i.item_no), 'description', i.description, 'unit', i.unit,
           'quantity', coalesce(i.quantity, 0), 'building', i.building_code, 'level', i.level,
           'work_item_id', i.dwl_work_item_id,
           'work_item_share_pct', ws.share_pct, 'work_item_masters', ws.masters,
           'programme', case when p.item_id is null then null else jsonb_build_object(
               'share_pct', p.share_pct, 'quantity', p.quantity, 'tasks', p.tasks) end,
           'links', (select jsonb_agg(jsonb_build_object(
               'metric_code', l.metric_code, 'unit', l.unit, 'factor_sum', l.factor_sum, 'nodes', l.nodes,
               'stale', (select count(*) from unnest(l.snapshots) x where x is not null and x is distinct from i.quantity)))
               from lnk l where l.src = i.src and l.item_id = i.id),
           'direct', case when d.item_id is null then null else jsonb_build_object(
               'quantity', d.quantity, 'tasks', d.tasks, 'unit', d.unit) end
         ) order by i.src, coalesce(i.item_code, i.item_no), i.id), '[]'::jsonb)
    into v_out
    from item i
    left join prog p on p.src = i.src and p.item_id = i.id
    left join dir d on d.src = i.src and d.item_id = i.id
    left join wi_share ws on ws.work_item_id = i.dwl_work_item_id;

  return v_out;
end;
$function$;
