-- G8 (core integration review 00-26-06-19): award conversion ran as a chain of
-- separate browser calls (stage → project type → BOQ → prelims → price list →
-- risks → snapshot → head contract). A failure part-way left the tender
-- "awarded" (a terminal stage, so the dialog cannot be re-run) with only part of
-- the priced data carried over.
--
-- qs_award_tender does the whole commercial part in ONE transaction: it either
-- completes or changes nothing. The programme refresh and the programme baseline
-- stay as separate later steps (Planning owns them, and both can be re-run from
-- Planning).
--
-- SECURITY INVOKER: the caller's own access rules apply to every table, exactly
-- as the old browser calls did.
--
-- Proof run on 2026-12-16 found the old browser carry-over could no longer work:
-- it creates a locked section and then adds lines, which qs_boq_item_lock_guard
-- (20261209160000) refuses ("This BOQ section is locked"). Award is the moment
-- the locked baseline is created, so this function turns on the QS lock bypass
-- (dcos.qs_unlock) for its own transaction only and restores it before returning.

create or replace function public.qs_award_tender(
  p_project_id  uuid,
  p_tender_id   uuid,
  p_from_stage  text,
  p_award_date  date,
  p_bid_price   numeric,
  p_options     jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path to 'public'
as $$
declare
  v_user        uuid := auth.uid();
  v_now         timestamptz := now();
  v_boq_count   int := 0;
  v_pre_count   int := 0;
  v_pl_count    int := 0;
  v_risk_count  int := 0;
  v_boq_id      uuid;
  v_pre_id      uuid;
  v_sec_id      uuid;
  v_seq         int;
  v_next        int;
  v_snapshot    boolean := false;
  v_contract    jsonb := p_options -> 'head_contract';
  v_rows        int;
  r             record;
  v_prev_unlock text := current_setting('dcos.qs_unlock', true);
begin
  if p_from_stage not in ('submitted', 'awaiting_result') then
    raise exception 'AWARD_STAGE: a tender can only be awarded from Submitted or Awaiting result (it is %)', p_from_stage
      using errcode = 'P0001';
  end if;

  if not exists (select 1 from tender_register t where t.id = p_tender_id and t.project_id = p_project_id) then
    raise exception 'AWARD_TENDER: tender % does not belong to project %', p_tender_id, p_project_id
      using errcode = 'P0001';
  end if;

  -- Carry over once only.
  if exists (
    select 1
      from qs_boq_items i
      join tender_boq_items t on t.id = i.source_tender_boq_item_id
     where i.project_id = p_project_id and t.tender_id = p_tender_id
  ) or exists (select 1 from qs_contract_snapshots s where s.project_id = p_project_id and s.tender_id = p_tender_id) then
    raise exception 'AWARD_DONE: this tender has already been carried over to the contract'
      using errcode = 'P0001';
  end if;

  -- 1. Record the award (only if nobody else has moved the stage meanwhile).
  update project_precontract_details
     set tender_stage = 'awarded',
         award_status = 'awarded',
         award_date = p_award_date,
         stage_changed_at = v_now,
         updated_at = v_now
   where project_id = p_project_id
     and tender_stage = p_from_stage;
  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    raise exception 'AWARD_STALE: this tender was updated by someone else. Reload and try again.'
      using errcode = 'P0001';
  end if;

  -- 2. Same project becomes post-contract.
  update projects
     set project_type = 'awarded',
         contract_value = p_bid_price,
         updated_at = v_now
   where id = p_project_id;
  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    raise exception 'AWARD_PROJECT: the project could not be changed to post-contract (no access?)'
      using errcode = 'P0001';
  end if;

  -- Creating the locked baseline: lines go into sections that are already locked.
  perform set_config('dcos.qs_unlock', 'on', true);

  -- Next BOQ number for the project (BOQ-001, BOQ-002, ...).
  select coalesce(max(nullif(regexp_replace(b.boq_number, '\D', '', 'g'), '')::int), 0) + 1
    into v_next
    from qs_boq b
   where b.project_id = p_project_id;

  -- 3. Contract BOQ: locked header, sections in tender order, locked lines.
  if coalesce((p_options ->> 'boq')::boolean, true)
     and exists (select 1 from tender_boq_items where tender_id = p_tender_id) then
    insert into qs_boq (project_id, boq_number, title, description, boq_type, status, currency_code, created_by)
    values (p_project_id, 'BOQ-' || lpad(v_next::text, 3, '0'), 'Tender BOQ Baseline',
            'Carried over from tender cost estimation — locked baseline', 'main_works', 'locked', 'USD', v_user)
    returning id into v_boq_id;
    v_next := v_next + 1;

    v_seq := 10;
    for r in
      select coalesce(nullif(section, ''), 'General') as title, min(sort_order) as first_sort, min(created_at) as first_at
        from tender_boq_items
       where tender_id = p_tender_id
       group by 1
       order by 2 nulls last, 3, 1
    loop
      insert into qs_boq_sections (project_id, boq_id, title, seq, baseline_status, locked_at)
      values (p_project_id, v_boq_id, r.title, v_seq, 'locked', v_now)
      returning id into v_sec_id;
      v_seq := v_seq + 10;

      insert into qs_boq_items (
        project_id, boq_section_id, seq, item_no, item_code, description, unit, quantity, unit_rate,
        contingency_pct, is_provisional, notes, wbs_node_id, wbs_node_source, budget_code_id,
        dwl_work_item_id, building_code, level, discipline, section, sub_section, sub_element,
        source_tender_boq_item_id, baseline_status, locked_at)
      select p_project_id, v_sec_id,
             (row_number() over (order by t.sort_order nulls last, t.created_at, t.item_code)) * 10,
             t.item_code, t.item_code, t.description, t.unit, t.quantity, t.unit_rate,
             0, false, t.notes, t.wbs_node_id, coalesce(t.wbs_node_source, 'auto'), t.budget_code_id,
             t.dwl_work_item_id, t.building_code, t.level, t.discipline, t.section, t.sub_section, t.sub_element,
             t.id, 'locked', v_now
        from tender_boq_items t
       where t.tender_id = p_tender_id
         and coalesce(nullif(t.section, ''), 'General') = r.title;
      get diagnostics v_rows = row_count;
      v_boq_count := v_boq_count + v_rows;
    end loop;
  end if;

  -- 4. Preliminaries: their own locked BOQ with one section.
  if coalesce((p_options ->> 'prelims')::boolean, true)
     and exists (select 1 from tender_preliminaries_items where tender_id = p_tender_id) then
    insert into qs_boq (project_id, boq_number, title, description, boq_type, status, currency_code, created_by)
    values (p_project_id, 'BOQ-' || lpad(v_next::text, 3, '0'), 'Tender Preliminaries Baseline',
            'Carried over from tender preliminaries — locked baseline', 'preliminary', 'locked', 'USD', v_user)
    returning id into v_pre_id;

    insert into qs_boq_sections (project_id, boq_id, title, description, seq, baseline_status, locked_at)
    values (p_project_id, v_pre_id, 'Preliminaries', 'Tender preliminaries carried over as locked baseline', 10, 'locked', v_now)
    returning id into v_sec_id;

    insert into qs_boq_items (
      project_id, boq_section_id, seq, item_no, description, unit, quantity, unit_rate,
      contingency_pct, is_provisional, notes, budget_code_id, baseline_status, locked_at)
    select p_project_id, v_sec_id,
           (row_number() over (order by t.sort_order nulls last, t.created_at, t.code)) * 10,
           t.code, t.description, t.unit, t.quantity, t.rate,
           0, false, t.notes, t.budget_code_id, 'locked', v_now
      from tender_preliminaries_items t
     where t.tender_id = p_tender_id;
    get diagnostics v_pre_count = row_count;
  end if;

  -- 5. Price list.
  if coalesce((p_options ->> 'price_list')::boolean, true) then
    insert into qs_price_list_items (
      project_id, item_code, section, sub_section, sub_element, description, unit,
      labor_net_cost, labor_margin_pct, material_net_cost, material_margin_pct,
      basis_source, budget_code_id, source_tender_price_list_id)
    select p_project_id, t.item_code, t.section, t.sub_section, t.sub_element, t.description, t.unit,
           t.labor_net_cost, t.labor_margin_pct, t.material_net_cost, t.material_margin_pct,
           t.basis_source, t.budget_code_id, t.id
      from tender_price_list t
     where t.tender_id = p_tender_id;
    get diagnostics v_pl_count = row_count;
  end if;

  -- 6. Risks.
  if coalesce((p_options ->> 'risks')::boolean, true) then
    insert into qs_risk_items (project_id, risk_no, description, category, likelihood, impact,
                               priced_amount, mitigation, owner, source)
    select p_project_id, t.risk_no, t.description, t.category, t.likelihood, t.impact,
           coalesce(t.priced_amount, 0), t.mitigation, t.owner, 'tender_conversion'
      from tender_risk_items t
     where t.tender_id = p_tender_id;
    get diagnostics v_risk_count = row_count;
  end if;

  -- 7. Price snapshot from the latest bid summary.
  insert into qs_contract_snapshots (
    project_id, tender_id, tender_project_id, converted_by,
    direct_cost, preliminaries, subcontract_cost, overhead_pct, overhead_amount, profit_pct, profit_amount,
    contingency, risk_allowance, vat_pct, vat_amount, total_bid_price,
    boq_item_count, price_list_count, prelims_count, risk_count)
  select p_project_id, p_tender_id, p_project_id, v_user,
         coalesce(bs.direct_cost, 0), coalesce(bs.preliminaries, 0), coalesce(bs.subcontract_cost, 0),
         coalesce(bs.overhead_pct, 0), coalesce(bs.overhead_amount, 0), coalesce(bs.profit_pct, 0), coalesce(bs.profit_amount, 0),
         coalesce(bs.contingency, 0), coalesce(bs.risk_allowance, 0), coalesce(bs.vat_pct, 0), coalesce(bs.vat_amount, 0),
         coalesce(bs.total_bid_price, 0),
         v_boq_count, v_pl_count, v_pre_count, v_risk_count
    from tender_bid_summaries bs
   where bs.tender_id = p_tender_id
   order by bs.revision_no desc nulls last
   limit 1;
  get diagnostics v_rows = row_count;
  v_snapshot := v_rows > 0;

  -- 8. Head contract (draft), when asked for. The browser builds the text fields.
  if v_contract is not null and jsonb_typeof(v_contract) = 'object' then
    if coalesce(btrim(v_contract ->> 'contract_no'), '') = '' then
      raise exception 'AWARD_CONTRACT: enter the head contract number' using errcode = 'P0001';
    end if;
    insert into contract_register (
      project_id, contract_no, contract_type, title, party_name, contract_value, currency,
      start_date, end_date, status, payment_terms, notes, created_by)
    values (
      p_project_id, btrim(v_contract ->> 'contract_no'), 'head_contract',
      coalesce(v_contract ->> 'title', ''), coalesce(nullif(v_contract ->> 'party_name', ''), 'Client'),
      coalesce(p_bid_price, 0), coalesce(nullif(v_contract ->> 'currency', ''), 'USD'),
      nullif(v_contract ->> 'start_date', '')::date, nullif(v_contract ->> 'end_date', '')::date,
      'draft', v_contract ->> 'payment_terms', v_contract ->> 'notes', v_user);
  end if;

  perform set_config('dcos.qs_unlock', coalesce(v_prev_unlock, ''), true);

  return jsonb_build_object(
    'boq_id', v_boq_id,
    'boq_items', v_boq_count,
    'prelims_id', v_pre_id,
    'prelims_items', v_pre_count,
    'price_list', v_pl_count,
    'risks', v_risk_count,
    'snapshot', v_snapshot,
    'head_contract', v_contract is not null and jsonb_typeof(v_contract) = 'object'
  );
end;
$$;

revoke all on function public.qs_award_tender(uuid, uuid, text, date, numeric, jsonb) from public;
grant execute on function public.qs_award_tender(uuid, uuid, text, date, numeric, jsonb) to authenticated;

comment on function public.qs_award_tender(uuid, uuid, text, date, numeric, jsonb) is
  'G8: award a tender in place in one transaction — stage, project type, contract BOQ, preliminaries, price list, risks, price snapshot and draft head contract. All or nothing.';
