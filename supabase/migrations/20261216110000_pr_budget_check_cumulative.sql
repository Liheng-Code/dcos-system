-- Core integration review 2026-12-16 (doc 00-26-06-19), gaps G4 + G6.
--
-- G6  A BOQ line's requisition cap is its quantity plus the quantity of approved (or implemented) variations on it.
--     Variations never change qs_boq_items.quantity, so the two add up without double counting.
-- G4  The budget check on a purchase request counts what is already committed against the same BOQ line and budget
--     code: earlier requests and their orders, and orders placed straight on a line. The target is the line's value
--     plus approved variations, worked out by the database: procurement_pr_budget_check() for the form, and
--     procurement_confirm_budget() recomputes it when the confirmation is saved, so a typed-over figure is not kept.
--
-- Additive: new functions, new columns appended to qs_v_boq_requisition_status (remaining_quantity now counts
-- variations), and replaced bodies of check_pr_item_quantity and procurement_confirm_budget.

-- ── 1. What is committed against BOQ lines ───────────────────────────────────
-- A request line counts at its order value once ordered (orders not cancelled), else at its estimate; requests that are
-- cancelled or rejected do not count. Orders placed straight on a BOQ line (no request line) count at their value.
-- Security invoker: through the view it sees what the caller may see; called from a definer function it sees all.
create or replace function public.qs_boq_line_commitments(p_boq_item_ids uuid[], p_exclude_pr uuid default null)
returns table (boq_item_id uuid, committed_amount numeric)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  with req as (
    select pi.boq_item_id,
           coalesce(
             (select sum(coalesce(poi.total_price, poi.quantity_ordered * poi.unit_price, 0))
                from procurement_po_items poi
                join procurement_pos po on po.id = poi.po_id and po.status <> 'cancelled'
               where poi.pr_item_id = pi.id),
             pi.estimated_total, 0) as amount
      from procurement_pr_items pi
      join procurement_prs pr on pr.id = pi.pr_id
     where pi.boq_item_id = any(p_boq_item_ids)
       and pr.approval_status not in ('cancelled', 'rejected')
       and (p_exclude_pr is null or pr.id <> p_exclude_pr)
  ), direct as (
    select poi.boq_item_id, coalesce(poi.total_price, poi.quantity_ordered * poi.unit_price, 0) as amount
      from procurement_po_items poi
      join procurement_pos po on po.id = poi.po_id and po.status <> 'cancelled'
     where poi.boq_item_id = any(p_boq_item_ids) and poi.pr_item_id is null
  )
  select x.boq_item_id, sum(x.amount)
    from (select * from req union all select * from direct) x
   group by x.boq_item_id
$$;
grant execute on function public.qs_boq_line_commitments(uuid[], uuid) to authenticated;
comment on function public.qs_boq_line_commitments(uuid[], uuid) is
  'G4: amount committed per BOQ line by requests (at order value once ordered) and direct orders; optionally without one request.';

-- ── 2. Requisition status: variations, revised quantity and value, commitments ─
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
    -- G6: what may still be requested is the revised quantity (BOQ + approved variations)
    bi.quantity + COALESCE(vo.vo_qty, 0::numeric) - COALESCE(req.requisitioned_qty, 0::numeric) AS remaining_quantity,
    po.po_ids,
    bi.wbs_node_id,
    COALESCE(vo.vo_qty, 0::numeric) AS vo_quantity,
    COALESCE(vo.vo_amount, 0::numeric) AS vo_amount,
    bi.quantity + COALESCE(vo.vo_qty, 0::numeric) AS revised_quantity,
    COALESCE(bi.total_amount, 0::numeric) + COALESCE(vo.vo_amount, 0::numeric) AS revised_amount,
    COALESCE(cm.committed_amount, 0::numeric) AS committed_amount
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
                  WHERE pi2.boq_item_id = bi.id)) OR poi.boq_item_id = bi.id) po ON true
     LEFT JOIN LATERAL ( SELECT sum(voi.quantity) AS vo_qty, sum(voi.total_amount) AS vo_amount
           FROM qs_vo_items voi
             JOIN qs_variation_orders v ON v.id = voi.vo_id AND v.status = ANY (ARRAY['approved'::text, 'implemented'::text])
          WHERE voi.boq_item_id = bi.id) vo ON true
     LEFT JOIN LATERAL ( SELECT c.committed_amount
           FROM public.qs_boq_line_commitments(ARRAY[bi.id]) c) cm ON true;

-- ── 3. G6: the requisition cap counts approved variations ────────────────────
create or replace function public.check_pr_item_quantity()
 returns trigger
 language plpgsql
as $function$
declare
  v_boq_qty numeric;
  v_vo_qty  numeric;
  v_used    numeric;
  v_code    text;
begin
  if NEW.boq_item_id is null then
    return NEW;
  end if;

  select bi.quantity, coalesce(bi.item_no, bi.item_code, bi.id::text) into strict v_boq_qty, v_code
    from public.qs_boq_items bi
    where bi.id = NEW.boq_item_id;

  -- approved and implemented variations add to (or, as omissions, take from) the line's quantity
  select coalesce(sum(voi.quantity), 0) into v_vo_qty
    from public.qs_vo_items voi
    join public.qs_variation_orders v on v.id = voi.vo_id and v.status in ('approved', 'implemented')
    where voi.boq_item_id = NEW.boq_item_id;

  select coalesce(sum(pi.quantity), 0) into v_used
    from public.procurement_pr_items pi
    join public.procurement_prs pr on pr.id = pi.pr_id
    where pi.boq_item_id = NEW.boq_item_id
      and pr.approval_status not in ('cancelled', 'rejected')
      and (TG_OP = 'INSERT' or pi.id != NEW.id);

  if v_used + NEW.quantity > v_boq_qty + v_vo_qty then
    raise exception 'Over-requisition: BOQ item % allows % (BOQ % + approved variations %), % already requested, cannot add %',
      v_code, v_boq_qty + v_vo_qty, v_boq_qty, v_vo_qty, v_used, NEW.quantity;
  end if;

  return NEW;
end;
$function$;

-- ── 4. G4: the budget check of one request, counting everything else ────────
-- lines: one per request line on a contract BOQ line.
--   target    = the BOQ line's value + approved variations
--   earlier   = committed on the line by other requests and orders (+ this request's earlier lines on the same BOQ line)
--   this      = this request line's estimate
--   remaining = target - earlier - this
-- codes: per budget code of those BOQ lines, over every contract line of the project with that code.
create or replace function public.procurement_pr_budget_check(p_pr_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_project uuid;
  v_lines   jsonb;
  v_codes   jsonb;
begin
  if not (public.has_permission('procurement', 'pr', 'view') or public.has_permission('procurement', 'pr', 'approve')) then
    raise exception 'PROC_FORBIDDEN: you do not have view permission on procurement pr' using errcode = 'P0001';
  end if;
  select project_id into v_project from procurement_prs where id = p_pr_id;
  if not found then
    raise exception 'PROC_NOT_FOUND: purchase requisition not found' using errcode = 'P0001';
  end if;

  with items as (
    select pi.id as pr_item_id, pi.line_no, pi.boq_item_id, coalesce(pi.estimated_total, 0) as this_amount
      from procurement_pr_items pi
     where pi.pr_id = p_pr_id and pi.boq_item_id is not null
  ), boq as (
    select bi.id, bi.budget_code_id, bi.baseline_status,
           coalesce(bi.total_amount, 0) + coalesce((
             select sum(voi.total_amount) from qs_vo_items voi
               join qs_variation_orders v on v.id = voi.vo_id and v.status in ('approved', 'implemented')
              where voi.boq_item_id = bi.id), 0) as target,
           coalesce((select sum(voi.total_amount) from qs_vo_items voi
               join qs_variation_orders v on v.id = voi.vo_id and v.status in ('approved', 'implemented')
              where voi.boq_item_id = bi.id), 0) as vo_amount
      from qs_boq_items bi
     where bi.id in (select boq_item_id from items)
  ), cm as (
    select * from public.qs_boq_line_commitments(array(select boq_item_id from items), p_pr_id)
  ), rows as (
    select i.pr_item_id, i.boq_item_id, b.budget_code_id, b.baseline_status, b.target, b.vo_amount, i.this_amount,
           coalesce(cm.committed_amount, 0)
             + coalesce(sum(i.this_amount) over (partition by i.boq_item_id order by i.line_no, i.pr_item_id
                                                 rows between unbounded preceding and 1 preceding), 0) as earlier
      from items i
      join boq b on b.id = i.boq_item_id
      left join cm on cm.boq_item_id = i.boq_item_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'pr_item_id', r.pr_item_id, 'boq_item_id', r.boq_item_id, 'budget_code_id', r.budget_code_id,
           'baseline_status', r.baseline_status, 'target', r.target, 'vo_amount', r.vo_amount,
           'earlier', r.earlier, 'this_amount', r.this_amount,
           'remaining', r.target - r.earlier - r.this_amount)), '[]'::jsonb)
    into v_lines
    from rows r;

  with codes as (
    select distinct (l ->> 'budget_code_id')::uuid as id
      from jsonb_array_elements(v_lines) l where l ->> 'budget_code_id' is not null
  ), code_lines as (
    select bi.id, bi.budget_code_id,
           coalesce(bi.total_amount, 0) + coalesce((
             select sum(voi.total_amount) from qs_vo_items voi
               join qs_variation_orders v on v.id = voi.vo_id and v.status in ('approved', 'implemented')
              where voi.boq_item_id = bi.id), 0) as target
      from qs_boq_items bi
     where bi.project_id = v_project and bi.budget_code_id in (select id from codes)
  ), cm as (
    select * from public.qs_boq_line_commitments(array(select id from code_lines), p_pr_id)
  ), agg as (
    select cl.budget_code_id, sum(cl.target) as budget, sum(coalesce(cm.committed_amount, 0)) as earlier
      from code_lines cl left join cm on cm.boq_item_id = cl.id
     group by cl.budget_code_id
  ), this as (
    select (l ->> 'budget_code_id')::uuid as budget_code_id, sum((l ->> 'this_amount')::numeric) as this_amount
      from jsonb_array_elements(v_lines) l where l ->> 'budget_code_id' is not null
     group by 1
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'budget_code_id', a.budget_code_id, 'code', bc.code, 'description', bc.description,
           'budget', a.budget, 'earlier', a.earlier, 'this_amount', t.this_amount,
           'remaining', a.budget - a.earlier - t.this_amount) order by bc.code), '[]'::jsonb)
    into v_codes
    from agg a
    join this t on t.budget_code_id = a.budget_code_id
    left join budget_codes bc on bc.id = a.budget_code_id;

  return jsonb_build_object(
    'lines', v_lines,
    'codes', v_codes,
    'over_budget',
      exists (select 1 from jsonb_array_elements(v_lines) l where (l ->> 'remaining')::numeric < 0)
      or exists (select 1 from jsonb_array_elements(v_codes) c where (c ->> 'remaining')::numeric < 0));
end;
$$;
revoke all on function public.procurement_pr_budget_check(uuid) from public, anon;
grant execute on function public.procurement_pr_budget_check(uuid) to authenticated;
comment on function public.procurement_pr_budget_check(uuid) is
  'G4: budget check of a request against its BOQ lines and budget codes, counting variations and earlier commitments.';

-- ── 5. Confirm budget: figures of BOQ-linked lines and the status come from the check ─
-- Same as the current procurement_confirm_budget, except:
--   * items on a BOQ-linked request line take target / amount / remaining from procurement_pr_budget_check;
--   * budget_status is worked out here (over when a linked line or budget code goes negative, or the other items'
--     remaining adds up below zero), and an over-budget confirmation needs a reason.
create or replace function public.procurement_confirm_budget(p_pr_id uuid, p_header jsonb, p_items jsonb)
 returns uuid
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_uid    uuid := public.proc_require_user();
  v_pr     public.procurement_prs%rowtype;
  v_bc     uuid;
  v_number text;
  v_pos    text;
  v_title  text;
  v_check  jsonb;
  v_status text;
begin
  select * into v_pr from public.procurement_prs where id = p_pr_id for update;
  if not found then
    raise exception 'PROC_NOT_FOUND: purchase requisition not found' using errcode = 'P0001';
  end if;
  if v_pr.approval_status <> 'under_budget_review' then
    raise exception 'PROC_INVALID_TRANSITION: a PR in status % cannot be budget-confirmed', v_pr.approval_status
      using errcode = 'P0001';
  end if;
  perform public.proc_require_permission('pr', 'approve');
  perform public.proc_check_sod(v_uid, coalesce(v_pr.created_by, v_pr.requested_by), v_pr.submitted_by, 'purchase requisition');

  begin
  if p_header is null or jsonb_typeof(p_header) <> 'object' then
    raise exception 'PROC_VALIDATION: p_header must be a JSON object' using errcode = 'P0001';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'PROC_VALIDATION: p_items must be a non-empty JSON array' using errcode = 'P0001';
  end if;
  if exists (
       select 1 from jsonb_array_elements(p_items) e
        where nullif(btrim(coalesce(e ->> 'item_description', '')), '') is null
           or (nullif(e ->> 'pr_item_id', '') is not null
               and not exists (select 1 from public.procurement_pr_items i
                                where i.id = (e ->> 'pr_item_id')::uuid and i.pr_id = p_pr_id))
     ) then
    raise exception 'PROC_VALIDATION: every item needs a description and must belong to this PR'
      using errcode = 'P0001';
  end if;

  -- G4: the database's figures for BOQ-linked lines, and the status from them plus the other items
  v_check := public.procurement_pr_budget_check(p_pr_id);
  v_status := case
    when (v_check ->> 'over_budget')::boolean then 'over_budget'
    when coalesce((
      select sum(coalesce(nullif(e ->> 'remaining_work_amount', '')::numeric, 0))
        from jsonb_array_elements(p_items) e
       where not exists (select 1 from jsonb_array_elements(v_check -> 'lines') l
                          where l ->> 'pr_item_id' = e ->> 'pr_item_id')), 0) < 0 then 'over_budget'
    else 'under_budget' end;
  if v_status = 'over_budget' and nullif(btrim(coalesce(p_header ->> 'reason_over_budget', '')), '') is null then
    raise exception 'PROC_VALIDATION: this request is over budget; give a reason' using errcode = 'P0001';
  end if;

  v_number := nullif(btrim(coalesce(p_header ->> 'bc_number', '')), '');
  if v_number is null then
    v_number := 'BC-' || to_char(now(), 'YYYY') || '-' || upper(substr(md5(random()::text || clock_timestamp()::text), 1, 6));
  end if;
  v_pos   := nullif(btrim(coalesce(p_header ->> 'signatory_position', '')), '');
  v_title := nullif(btrim(coalesce(p_header ->> 'bc_title', '')), '');

  insert into public.procurement_budget_confirmations (
    bc_number, pr_id, project_id, to_name, to_role, cc, bc_title, bc_type, ai_ref_no,
    registered_after_approved, signature_pic,
    reason_design_defect, reason_design_missing, reason_design_change_vo, reason_change_order,
    reason_design_change_no_cost, reason_design_change_mgmt_no_cost, reason_other,
    budget_status, reason_over_budget,
    attachment_detail_comparison, attachment_quotation, attachment_detail_budget, attachment_drawing, attachment_other,
    prepared_by, prepared_by_position, prepared_at,
    verified_by, verified_by_position, verified_at,
    approved_by, approved_by_position, approved_at,
    created_by, status_changed_by, status_changed_at
  ) values (
    v_number, p_pr_id, v_pr.project_id,
    nullif(p_header ->> 'to_name', ''), nullif(p_header ->> 'to_role', ''), nullif(p_header ->> 'cc', ''),
    v_title, nullif(p_header ->> 'bc_type', ''), nullif(p_header ->> 'ai_ref_no', ''),
    coalesce((p_header ->> 'registered_after_approved')::boolean, false), nullif(p_header ->> 'signature_pic', ''),
    coalesce((p_header ->> 'reason_design_defect')::boolean, false),
    coalesce((p_header ->> 'reason_design_missing')::boolean, false),
    coalesce((p_header ->> 'reason_design_change_vo')::boolean, false),
    coalesce((p_header ->> 'reason_change_order')::boolean, false),
    coalesce((p_header ->> 'reason_design_change_no_cost')::boolean, false),
    coalesce((p_header ->> 'reason_design_change_mgmt_no_cost')::boolean, false),
    nullif(p_header ->> 'reason_other', ''),
    v_status, case when v_status = 'over_budget' then nullif(p_header ->> 'reason_over_budget', '') end,
    coalesce((p_header ->> 'attachment_detail_comparison')::boolean, false),
    coalesce((p_header ->> 'attachment_quotation')::boolean, false),
    coalesce((p_header ->> 'attachment_detail_budget')::boolean, false),
    coalesce((p_header ->> 'attachment_drawing')::boolean, false),
    nullif(p_header ->> 'attachment_other', ''),
    v_pr.requested_by, coalesce(nullif(p_header ->> 'prepared_by_position', ''), 'Requester'), v_pr.preparation_date,
    v_uid, coalesce(nullif(p_header ->> 'verified_by_position', ''), v_pos), current_date,
    v_uid, coalesce(nullif(p_header ->> 'approved_by_position', ''), v_pos), current_date,
    v_uid, v_uid, now()
  ) returning id into v_bc;

  insert into public.procurement_budget_confirmation_items (
    bc_id, pr_item_id, line_no, budget_code, item_description,
    contract_target_budget, estimated_amount, remaining_work_amount
  )
  select v_bc,
         nullif(e ->> 'pr_item_id', '')::uuid,
         coalesce(nullif(e ->> 'line_no', '')::integer, n::integer),
         nullif(e ->> 'budget_code', ''),
         btrim(e ->> 'item_description'),
         coalesce((x.l ->> 'target')::numeric, nullif(e ->> 'contract_target_budget', '')::numeric),
         coalesce((x.l ->> 'this_amount')::numeric, nullif(e ->> 'estimated_amount', '')::numeric),
         coalesce((x.l ->> 'remaining')::numeric, nullif(e ->> 'remaining_work_amount', '')::numeric)
    from jsonb_array_elements(p_items) with ordinality as t(e, n)
    left join lateral (
      select c from jsonb_array_elements(v_check -> 'lines') c where c ->> 'pr_item_id' = e ->> 'pr_item_id' limit 1
    ) x(l) on true
   order by n;

  perform set_config('dcos.proc_transition', 'on', true);
  update public.procurement_prs
     set approval_status        = 'approved',
         approved_by            = v_uid,
         approved_at            = now(),
         budget_checked         = true,
         budget_checked_by      = v_uid,
         budget_check_notes     = v_title,
         budget_confirmation_id = v_bc,
         status_reason          = null,
         status_changed_by      = v_uid,
         status_changed_at      = now(),
         updated_at             = now()
   where id = p_pr_id;
  perform set_config('dcos.proc_transition', 'off', true);

  exception
    when invalid_text_representation or invalid_datetime_format or datetime_field_overflow
      or numeric_value_out_of_range or invalid_parameter_value or check_violation
      or not_null_violation or foreign_key_violation or unique_violation then
      raise exception 'PROC_VALIDATION: invalid input: %', sqlerrm using errcode = 'P0001';
  end;

  return v_bc;
end $function$;
