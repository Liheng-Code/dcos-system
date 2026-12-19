-- Core integration review 2026-12-16 (doc 00-26-06-19), gaps G1 + G14: BOQ lines sit on WBS nodes.
--
-- G1  Tender and contract BOQ lines get their WBS node from their location (building code + level) through the
--     Planning location map (plan_location_map), the same decisions the BOQ-to-programme bridge uses:
--       1. a confirmed map row for the line's building + level that names a node        -> that node
--       2. otherwise the building's node: a map row for the building's project-wide label ("All") that names a node,
--          else a WBS node of type 'building' coded like the building, else the parent most of the building's
--          mapped levels share                                                         -> that building node
--       3. no location, or nothing found                                                 -> no node (pick by hand)
--     wbs_node_source says how the node was set: 'auto' (from the location, kept in step when the line's location or
--     the location map changes) or 'manual' (picked by a person; never overwritten). Lines are filled when they are
--     written and backfilled here.
-- G14 The WBS delete guard counts BOQ lines on a node.
--
-- Placing a line on a node does not change its price, so a locked tender still accepts a node-only change.
-- Additive: two nullable columns, new functions and triggers, one column appended to a view.

-- ── 1. How the node was set ──────────────────────────────────────────────────
alter table public.tender_boq_items add column if not exists wbs_node_source text
  check (wbs_node_source in ('auto', 'manual'));
alter table public.qs_boq_items add column if not exists wbs_node_source text
  check (wbs_node_source in ('auto', 'manual'));
comment on column public.tender_boq_items.wbs_node_source is
  'auto: node follows the line''s building + level through plan_location_map; manual: picked by a person, kept.';
comment on column public.qs_boq_items.wbs_node_source is
  'auto: node follows the line''s building + level through plan_location_map; manual: picked by a person, kept.';

-- ── 2. Location -> WBS node ──────────────────────────────────────────────────
create or replace function public.qs_boq_resolve_wbs_node(p_project uuid, p_building text, p_level text)
returns uuid
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_building text := upper(btrim(coalesce(p_building, '')));
  v_level    text := upper(btrim(coalesce(p_level, '')));
  v_wide     boolean := v_level in ('', 'ALL', 'GENERAL', '-', 'N/A', 'PROJECT');
  v_node     uuid;
begin
  if p_project is null or (v_building = '' and v_level = '') then
    return null;
  end if;

  -- a blank building on a single-building project means that building
  if v_building = '' then
    select min(upper(btrim(building_code))) into v_building
      from plan_location_map
     where project_id = p_project and status = 'confirmed'
    having count(distinct upper(btrim(building_code))) = 1;
    v_building := coalesce(v_building, '');
  end if;

  -- 1. the level's confirmed node
  if not v_wide then
    select m.wbs_node_id into v_node
      from plan_location_map m
     where m.project_id = p_project and m.status = 'confirmed' and m.wbs_node_id is not null
       and upper(btrim(m.building_code)) = v_building and upper(btrim(m.qs_level_label)) = v_level
     and exists (select 1 from wbs_nodes n where n.id = m.wbs_node_id)
     limit 1;
    if v_node is not null then return v_node; end if;
  end if;

  if v_building = '' then
    return null;
  end if;

  -- 2a. the building's project-wide row, when it names a node
  select m.wbs_node_id into v_node
    from plan_location_map m
   where m.project_id = p_project and m.status = 'confirmed' and m.wbs_node_id is not null
     and upper(btrim(m.building_code)) = v_building
     and upper(btrim(m.qs_level_label)) in ('', 'ALL', 'GENERAL', '-', 'N/A', 'PROJECT')
     and exists (select 1 from wbs_nodes n where n.id = m.wbs_node_id)
   limit 1;
  if v_node is not null then return v_node; end if;

  -- 2b. a building node coded like the building
  select n.id into v_node
    from wbs_nodes n
   where n.project_id = p_project and n.node_type = 'building' and upper(btrim(n.wbs_code)) = v_building
   order by n.sort_order
   limit 1;
  if v_node is not null then return v_node; end if;

  -- 2c. the parent most of the building's mapped levels share
  select n.parent_id into v_node
    from plan_location_map m
    join wbs_nodes n on n.id = m.wbs_node_id
   where m.project_id = p_project and m.status = 'confirmed' and m.wbs_node_id is not null
     and upper(btrim(m.building_code)) = v_building and n.parent_id is not null
   group by n.parent_id
   order by count(*) desc, n.parent_id
   limit 1;
  return v_node;
end;
$$;
revoke all on function public.qs_boq_resolve_wbs_node(uuid, text, text) from public, anon, authenticated;
comment on function public.qs_boq_resolve_wbs_node(uuid, text, text) is
  'G1: the WBS node of a BOQ location (building + level) from plan_location_map; null when it cannot be placed.';

-- ── 3. Fill the node when a line is written ──────────────────────────────────
create or replace function public.qs_boq_line_wbs_node_fill()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_project uuid;
  v_moved   boolean;
  v_node    uuid;
begin
  -- qs_boq_refresh_wbs_nodes sets node and source itself
  if coalesce(current_setting('dcos.wbs_node_refresh', true), '') = 'on' then
    return new;
  end if;

  if tg_table_name = 'tender_boq_items' then
    select project_id into v_project from tender_register where id = new.tender_id;
  else
    v_project := new.project_id;
  end if;

  if tg_op = 'INSERT' then
    v_node := public.qs_boq_resolve_wbs_node(v_project, new.building_code, new.level);
    if new.wbs_node_id is null then
      new.wbs_node_id := v_node;
      new.wbs_node_source := case when v_node is null then null else 'auto' end;
    elsif new.wbs_node_source is null then
      -- a node given on insert (award carry-over, import): auto when it is what the location gives
      new.wbs_node_source := case when new.wbs_node_id = v_node then 'auto' else 'manual' end;
    end if;
    return new;
  end if;

  -- UPDATE: a node set by hand is kept ('manual'); clearing it lets the location place the line again
  -- (also when a WBS node delete clears the link: the location's node, if it still exists, takes the line)
  if new.wbs_node_id is distinct from old.wbs_node_id then
    if new.wbs_node_source is not distinct from old.wbs_node_source then
      if new.wbs_node_id is null then
        v_node := public.qs_boq_resolve_wbs_node(v_project, new.building_code, new.level);
        new.wbs_node_id := v_node;
        new.wbs_node_source := case when v_node is null then null else 'auto' end;
      else
        new.wbs_node_source := 'manual';
      end if;
    end if;
    return new;
  end if;

  if tg_table_name = 'tender_boq_items' then
    v_moved := (new.building_code, new.level, new.tender_id) is distinct from (old.building_code, old.level, old.tender_id);
  else
    v_moved := (new.building_code, new.level, new.project_id) is distinct from (old.building_code, old.level, old.project_id);
  end if;
  if v_moved and coalesce(new.wbs_node_source, 'auto') <> 'manual' then
    v_node := public.qs_boq_resolve_wbs_node(v_project, new.building_code, new.level);
    new.wbs_node_id := v_node;
    new.wbs_node_source := case when v_node is null then null else 'auto' end;
  end if;
  return new;
end;
$$;
revoke all on function public.qs_boq_line_wbs_node_fill() from public, anon, authenticated;

drop trigger if exists trg_tender_boq_items_wbs_node on public.tender_boq_items;
create trigger trg_tender_boq_items_wbs_node
  before insert or update of building_code, level, tender_id, wbs_node_id, wbs_node_source on public.tender_boq_items
  for each row execute function public.qs_boq_line_wbs_node_fill();

drop trigger if exists trg_qs_boq_items_wbs_node on public.qs_boq_items;
create trigger trg_qs_boq_items_wbs_node
  before insert or update of building_code, level, project_id, wbs_node_id, wbs_node_source on public.qs_boq_items
  for each row execute function public.qs_boq_line_wbs_node_fill();

-- ── 4. A locked tender accepts a node-only change ────────────────────────────
-- Same as the current tender_lock_guard, plus: an UPDATE of a tender BOQ line that changes only its WBS node passes
-- (placing a line is not pricing; it also lets a WBS node delete clear the link on a locked tender).
create or replace function public.tender_lock_guard()
 returns trigger
 language plpgsql
as $function$
declare
  v_tender uuid;
  v_skip   text[];
begin
  -- Maintenance escape hatch for admins running SQL directly: set local dcos.tender_unlock = 'on'.
  if coalesce(current_setting('dcos.tender_unlock', true), '') = 'on' then
    return coalesce(new, old);
  end if;

  v_tender := case when tg_op = 'DELETE' then old.tender_id else new.tender_id end;

  -- Gates may still move a locked bid revision's status (final on approval, submitted on submission).
  -- Generated columns are excluded: in a BEFORE trigger NEW does not carry their computed values yet.
  if tg_table_name = 'tender_bid_summaries' and tg_op = 'UPDATE'
     and (to_jsonb(new) - array['status','updated_at','overhead_amount','profit_amount','total_bid_price','vat_amount'])
       = (to_jsonb(old) - array['status','updated_at','overhead_amount','profit_amount','total_bid_price','vat_amount']) then
    return new;
  end if;

  -- G1: a BOQ line's WBS node is not pricing.
  if tg_table_name = 'tender_boq_items' and tg_op = 'UPDATE' then
    select array_agg(attname::text) into v_skip
      from pg_attribute where attrelid = tg_relid and attgenerated <> '';
    v_skip := coalesce(v_skip, '{}') || array['wbs_node_id', 'wbs_node_source', 'updated_at'];
    if (to_jsonb(new) - v_skip) = (to_jsonb(old) - v_skip) then
      return new;
    end if;
  end if;

  if public.tender_is_locked(v_tender)
     or (tg_op = 'UPDATE' and old.tender_id is distinct from new.tender_id and public.tender_is_locked(old.tender_id)) then
    raise exception 'Tender pricing is locked (internal review, approval or submitted). Return the bid to Tendering or record an addendum to change it.'
      using errcode = 'check_violation';
  end if;
  return coalesce(new, old);
end;
$function$;

-- ── 5. Keep auto-placed lines in step with the location map ──────────────────
create or replace function public.qs_boq_refresh_wbs_nodes(p_project uuid)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_n integer := 0;
  v_k integer;
begin
  if p_project is null then return 0; end if;
  perform set_config('dcos.wbs_node_refresh', 'on', true);

  with loc as (
    select building_code, level, public.qs_boq_resolve_wbs_node(p_project, building_code, level) as node
      from (select distinct building_code, level from qs_boq_items where project_id = p_project) d
  )
  update qs_boq_items b
     set wbs_node_id = loc.node,
         wbs_node_source = case when loc.node is null then null else 'auto' end
    from loc
   where b.project_id = p_project
     and b.building_code is not distinct from loc.building_code and b.level is not distinct from loc.level
     and coalesce(b.wbs_node_source, 'auto') <> 'manual'
     and (b.wbs_node_id is distinct from loc.node
          or b.wbs_node_source is distinct from case when loc.node is null then null else 'auto' end);
  get diagnostics v_k = row_count; v_n := v_n + v_k;

  with loc as (
    select building_code, level, public.qs_boq_resolve_wbs_node(p_project, building_code, level) as node
      from (select distinct b.building_code, b.level
              from tender_boq_items b join tender_register t on t.id = b.tender_id
             where t.project_id = p_project) d
  )
  update tender_boq_items b
     set wbs_node_id = loc.node,
         wbs_node_source = case when loc.node is null then null else 'auto' end
    from loc, tender_register t
   where t.id = b.tender_id and t.project_id = p_project
     and b.building_code is not distinct from loc.building_code and b.level is not distinct from loc.level
     and coalesce(b.wbs_node_source, 'auto') <> 'manual'
     and (b.wbs_node_id is distinct from loc.node
          or b.wbs_node_source is distinct from case when loc.node is null then null else 'auto' end);
  get diagnostics v_k = row_count; v_n := v_n + v_k;

  perform set_config('dcos.wbs_node_refresh', '', true);
  return v_n;
end;
$$;
revoke all on function public.qs_boq_refresh_wbs_nodes(uuid) from public, anon, authenticated;
comment on function public.qs_boq_refresh_wbs_nodes(uuid) is
  'G1: re-place the project''s auto-placed BOQ lines on WBS nodes from their location; returns lines changed.';

create or replace function public.plan_location_map_refresh_boq_nodes()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.qs_boq_refresh_wbs_nodes(coalesce(new.project_id, old.project_id));
  if tg_op = 'UPDATE' and new.project_id is distinct from old.project_id then
    perform public.qs_boq_refresh_wbs_nodes(old.project_id);
  end if;
  return null;
end;
$$;
revoke all on function public.plan_location_map_refresh_boq_nodes() from public, anon, authenticated;

drop trigger if exists trg_plan_location_map_boq_nodes on public.plan_location_map;
create trigger trg_plan_location_map_boq_nodes
  after insert or update or delete on public.plan_location_map
  for each row execute function public.plan_location_map_refresh_boq_nodes();

-- ── 6. Backfill ──────────────────────────────────────────────────────────────
select public.qs_boq_refresh_wbs_nodes(p.id)
  from (select project_id as id from qs_boq_items where project_id is not null
        union
        select t.project_id from tender_boq_items b join tender_register t on t.id = b.tender_id
         where t.project_id is not null) p;

-- ── 7. Raise PR: the lines' node, and their nearest shared node ──────────────
create or replace view public.qs_v_boq_requisition_status
with (security_invoker = true) as
 SELECT bi.id AS boq_item_id,
    bi.project_id,
    bi.boq_section_id,
    b.id AS boq_id,
    b.boq_number,
    b.boq_type,
    bi.seq,
    bi.item_no,
    bi.item_code,
    bi.description,
    bi.unit,
    bi.quantity AS boq_quantity,
    bi.unit_rate,
    bi.total_amount,
    bi.elemental_category,
    bi.budget_code_id,
    bc.code_letter AS budget_code_letter,
    bcg.name AS budget_group_name,
    bi.baseline_status,
    COALESCE(req.requisitioned_qty, 0::numeric) AS requisitioned_quantity,
    COALESCE(po.ordered_qty, 0::numeric) AS ordered_quantity,
    COALESCE(po.delivered_qty, 0::numeric) AS delivered_quantity,
    bi.quantity - COALESCE(req.requisitioned_qty, 0::numeric) AS remaining_quantity,
    po.po_ids,
    bi.wbs_node_id
   FROM qs_boq_items bi
     JOIN qs_boq_sections s ON s.id = bi.boq_section_id
     JOIN qs_boq b ON b.id = s.boq_id
     LEFT JOIN budget_codes bc ON bc.id = bi.budget_code_id
     LEFT JOIN budget_code_groups bcg ON bcg.code_letter = bc.code_letter
     LEFT JOIN LATERAL ( SELECT sum(pi.quantity) AS requisitioned_qty
           FROM procurement_pr_items pi
             JOIN procurement_prs pr ON pr.id = pi.pr_id
          WHERE pi.boq_item_id = bi.id AND (pr.approval_status <> ALL (ARRAY['cancelled'::text, 'rejected'::text]))) req ON true
     LEFT JOIN LATERAL ( SELECT sum(poi.quantity_ordered) AS ordered_qty,
            sum(poi.quantity_delivered) AS delivered_qty,
            string_agg(DISTINCT po_1.po_number, ', '::text ORDER BY po_1.po_number) AS po_ids
           FROM procurement_po_items poi
             JOIN procurement_pos po_1 ON po_1.id = poi.po_id AND po_1.status <> 'cancelled'::text
          WHERE (poi.pr_item_id IN ( SELECT pi2.id
                   FROM procurement_pr_items pi2
                  WHERE pi2.boq_item_id = bi.id)) OR poi.boq_item_id = bi.id) po ON true;

-- The nearest node all the given nodes sit under (themselves included); null when none is shared.
create or replace function public.wbs_common_ancestor(p_node_ids uuid[])
returns uuid
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  with recursive starts as (
    select distinct x as id from unnest(p_node_ids) x where x is not null
  ), up as (
    select s.id as start, s.id as anc, 0 as dist from starts s join wbs_nodes n on n.id = s.id
    union all
    select up.start, n.parent_id, up.dist + 1
      from up join wbs_nodes n on n.id = up.anc
     where n.parent_id is not null
  )
  select anc from up
   group by anc
  having count(distinct start) = (select count(*) from starts)
   order by max(dist)
   limit 1
$$;
grant execute on function public.wbs_common_ancestor(uuid[]) to authenticated;

-- ── 8. G14: the WBS delete guard counts BOQ lines ────────────────────────────
create or replace function public.wbs_node_dependents(p_node_id uuid, p_subtree boolean default true)
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_nodes uuid[];
  v_tasks uuid[];
  v_out   jsonb := '[]'::jsonb;
  v_n     bigint;
  r       record;
begin
  if p_subtree then
    with recursive sub as (
      select id from public.wbs_nodes where id = p_node_id
      union all
      select n.id from public.wbs_nodes n join sub on n.parent_id = sub.id)
    select array_agg(id) into v_nodes from sub;
  else
    v_nodes := array[p_node_id];
  end if;
  select coalesce(array_agg(id), '{}') into v_tasks from public.wbs_tasks where wbs_node_id = any(v_nodes);

  select count(*) into v_n from public.wbs_tasks
   where id = any(v_tasks) and (coalesce(progress, 0) > 0 or actual_start_date is not null or actual_finish_date is not null);
  if v_n > 0 then v_out := v_out || jsonb_build_object('label', 'activities with progress or actual dates', 'count', v_n); end if;

  for r in
    select * from (values
      ('qs_boq_items',             'wbs_node_id', 'node', 'contract BOQ lines'),
      ('tender_boq_items',         'wbs_node_id', 'node', 'tender BOQ lines'),
      ('procurement_prs',          'wbs_node_id', 'node', 'purchase requests'),
      ('procurement_prs',          'task_id',     'task', 'purchase requests'),
      ('procurement_pos',          'wbs_node_id', 'node', 'purchase orders'),
      ('inv_material_requisitions','wbs_node_id', 'node', 'material requisitions'),
      ('inv_material_requisitions','task_id',     'task', 'material requisitions'),
      ('inv_movements',            'wbs_node_id', 'node', 'stock movements'),
      ('inspection_requests',      'wbs_node_id', 'node', 'inspection requests'),
      ('inspection_requests',      'wbs_task_id', 'task', 'inspection requests'),
      ('itps',                     'wbs_node_id', 'node', 'ITPs'),
      ('ncrs',                     'wbs_node_id', 'node', 'NCRs'),
      ('submittal_packages',       'wbs_node_id', 'node', 'submittals'),
      ('documents',                'wbs_node_id', 'node', 'documents'),
      ('document_revision_task_links', 'task_id', 'task', 'document links'),
      ('dr_activity_progress',     'wbs_node_id', 'node', 'daily report progress entries'),
      ('dr_activity_progress',     'task_id',     'task', 'daily report progress entries'),
      ('dr_inspection_requests',   'wbs_node_id', 'node', 'daily report inspection requests'),
      ('dr_delay_events',          'wbs_node_id', 'node', 'daily report delay events'),
      ('dr_delay_events',          'task_id',     'task', 'daily report delay events'),
      ('site_daily_report_activities', 'task_id', 'task', 'site daily report entries'),
      ('site_manpower',            'wbs_node_id', 'node', 'site manpower records'),
      ('site_manpower',            'wbs_task_id', 'task', 'site manpower records'),
      ('site_progress_photos',     'wbs_node_id', 'node', 'progress photos'),
      ('site_progress_photos',     'wbs_task_id', 'task', 'progress photos'),
      ('timesheet_entries',        'wbs_node_id', 'node', 'timesheet entries'),
      ('timesheet_entries',        'task_id',     'task', 'timesheet entries'),
      ('overtime_requests',        'wbs_node_id', 'node', 'overtime requests'),
      ('delay_register',           'wbs_task_id', 'task', 'delay register entries'),
      ('delay_register_tasks',     'wbs_task_id', 'task', 'delay register entries'),
      ('plan_task_quantity_progress', 'task_id',  'task', 'quantity progress records'),
      ('qs_cost_transactions',     'wbs_node_id', 'node', 'cost transactions'),
      ('account_journal_lines',    'wbs_node_id', 'node', 'journal lines'),
      ('subcontract_items',        'wbs_node_id', 'node', 'subcontract items'),
      ('subcontract_back_charges', 'wbs_task_id', 'task', 'subcontract back-charges'),
      ('design_drawings',          'wbs_node_id', 'node', 'drawings'),
      ('design_rfi',               'wbs_node_id', 'node', 'RFIs')
    ) as v(tbl, col, scope, label)
  loop
    continue when to_regclass('public.' || r.tbl) is null;
    continue when r.scope = 'task' and cardinality(v_tasks) = 0;
    execute format('select count(*) from public.%I where %I = any($1)', r.tbl, r.col)
      into v_n using case when r.scope = 'node' then v_nodes else v_tasks end;
    if v_n > 0 then
      -- the same kind of record may be counted through the node and through its activities: add them up
      if exists (select 1 from jsonb_array_elements(v_out) e where e ->> 'label' = r.label) then
        select jsonb_agg(case when e ->> 'label' = r.label
                              then jsonb_set(e, '{count}', to_jsonb((e ->> 'count')::bigint + v_n)) else e end)
          into v_out from jsonb_array_elements(v_out) e;
      else
        v_out := v_out || jsonb_build_object('label', r.label, 'count', v_n);
      end if;
    end if;
  end loop;
  return v_out;
end;
$function$;
