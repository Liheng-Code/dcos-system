-- Core integration review 2026-12-16 (doc 00-26-06-19), gap G3: purchase orders feed QS Cost Control.
--
-- Cost Control reads qs_cost_transactions: type 'po' is committed cost, every other type is actual cost. Nothing wrote
-- that table, so committed and actual stayed $0. Now each purchase order keeps its own rows in step, one database
-- function (qs_cost_sync_po), called by triggers in the same transaction as the change, so it is all or nothing:
--
--   'po'        per order line, at the line value, while the order is approved or later (not draft, submitted or
--               cancelled)                                                                   -> committed
--   'invoice'   per order line, its share (by line value) of what is invoiced against the order: the larger of
--               the approved procurement invoice matches and the approved or paid AP invoices (excl. tax), so an
--               invoice recorded in both places is counted once                              -> actual
--   'delivery'  per order line, the accepted quantity's value not yet invoiced               -> actual
--
-- So actual per line = the larger of delivered value and invoiced value, never both. Each row points back to its
-- order and order line (source_type / source_id / source_line_id), carries the BOQ line, the WBS node (the BOQ line's,
-- else the order's) and the supplier. Fed rows can't be edited by hand: change the order instead.
--
-- Additive: three nullable columns, a partial unique index, new functions and triggers, and a backfill.

-- ── 1. Where a cost row came from ────────────────────────────────────────────
alter table public.qs_cost_transactions add column if not exists source_type text
  check (source_type in ('procurement_po'));
alter table public.qs_cost_transactions add column if not exists source_id uuid;
alter table public.qs_cost_transactions add column if not exists source_line_id uuid;
comment on column public.qs_cost_transactions.source_type is
  'G3: procurement_po = written by qs_cost_sync_po from a purchase order; null = entered by hand.';
comment on column public.qs_cost_transactions.source_id is 'G3: the purchase order (procurement_pos.id).';
comment on column public.qs_cost_transactions.source_line_id is 'G3: the order line (procurement_po_items.id).';

create unique index if not exists qs_cost_tx_po_line_type_uidx
  on public.qs_cost_transactions (source_line_id, transaction_type)
  where source_type = 'procurement_po';
create index if not exists qs_cost_tx_source_idx
  on public.qs_cost_transactions (source_id) where source_type is not null;

-- ── 2. One order's cost rows ─────────────────────────────────────────────────
create or replace function public.qs_cost_sync_po(p_po_id uuid)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_po       procurement_pos%rowtype;
  v_live     boolean;
  v_invoiced numeric := 0;
  v_value    numeric := 0;
  v_vendor   text;
  v_n        integer := 0;
  v_k        integer;
begin
  perform set_config('dcos.cost_feed', 'on', true);

  select * into v_po from procurement_pos where id = p_po_id;
  v_live := found and v_po.project_id is not null
            and v_po.status in ('approved', 'issued', 'partially_delivered', 'delivered', 'under_invoice_match', 'closed', 'on_hold');

  if v_live then
    select supplier_name into v_vendor from procurement_suppliers where id = v_po.supplier_id;
    -- invoiced against the order: the larger of the two places an invoice is recorded
    select greatest(
             coalesce((select sum(m.invoice_amount) from procurement_invoice_matches m
                        where m.po_id = p_po_id and m.status in ('matched', 'approved')), 0),
             coalesce((select sum(a.amount) from account_ap_invoices a
                        where a.po_id = p_po_id and a.status in ('approved', 'paid')), 0))
      into v_invoiced;
    select coalesce(sum(coalesce(i.total_price, i.quantity_ordered * i.unit_price, 0)), 0) into v_value
      from procurement_po_items i
     where i.po_id = p_po_id and coalesce(i.item_type, 'line') = 'line';
  end if;

  if to_regclass('pg_temp._qs_cost_feed') is null then
  create temp table _qs_cost_feed (
    source_line_id uuid, transaction_type text, project_id uuid, boq_item_id uuid, wbs_node_id uuid,
    description text, quantity numeric, unit text, unit_cost numeric, total_cost numeric,
    reference_number text, vendor_name text, cost_date date, currency char(3)
  ) on commit drop;
  end if;
  delete from _qs_cost_feed;

  if v_live then
    insert into _qs_cost_feed
    with lines as (
      select i.id, i.unit, i.item_description,
             coalesce(i.quantity_ordered, 0) as qty_ordered,
             coalesce(i.quantity_accepted, i.quantity_delivered, 0) as qty_accepted,
             coalesce(i.unit_price, case when coalesce(i.quantity_ordered, 0) <> 0
                                         then i.total_price / i.quantity_ordered end, 0) as price,
             coalesce(i.total_price, i.quantity_ordered * i.unit_price, 0) as value,
             coalesce(i.boq_item_id, pri.boq_item_id) as boq_item_id
        from procurement_po_items i
        left join procurement_pr_items pri on pri.id = i.pr_item_id
       where i.po_id = p_po_id and coalesce(i.item_type, 'line') = 'line'
    ), shares as (
      select l.*,
             case when v_value > 0 then round(v_invoiced * l.value / v_value, 2) else 0 end as invoiced,
             round(l.qty_accepted * l.price, 2) as delivered
        from lines l
    ), placed as (
      select s.*, coalesce(b.wbs_node_id, v_po.wbs_node_id, pr.wbs_node_id) as node
        from shares s
        left join qs_boq_items b on b.id = s.boq_item_id
        left join procurement_prs pr on pr.id = v_po.pr_id
    )
    select p.id, t.kind, v_po.project_id, p.boq_item_id, p.node,
           left(v_po.po_number || ' · ' || coalesce(p.item_description, ''), 500),
           case t.kind when 'po' then p.qty_ordered when 'delivery' then p.qty_accepted end,
           p.unit,
           case when t.kind in ('po', 'delivery') then p.price end,
           t.amount,
           v_po.po_number, v_vendor,
           coalesce(v_po.po_date, v_po.issued_date, v_po.approved_at::date, v_po.created_at::date, current_date),
           coalesce(v_po.currency, 'USD')
      from placed p
      cross join lateral (values
        ('po',       p.value),
        ('invoice',  p.invoiced),
        ('delivery', greatest(p.delivered - p.invoiced, 0))
      ) t(kind, amount)
     where t.amount <> 0;
  end if;

  -- rows that should no longer be there
  delete from qs_cost_transactions c
   where c.source_type = 'procurement_po' and c.source_id = p_po_id
     and not exists (select 1 from _qs_cost_feed f
                      where f.source_line_id = c.source_line_id and f.transaction_type = c.transaction_type);
  get diagnostics v_k = row_count; v_n := v_n + v_k;

  -- add or change the rest (only rows whose values differ are written)
  insert into qs_cost_transactions as c (
    project_id, boq_item_id, wbs_node_id, transaction_type, cost_category, description, quantity, unit, unit_cost,
    total_cost, reference_number, vendor_name, cost_date, payment_status, currency, exchange_rate,
    source_type, source_id, source_line_id, notes)
  select f.project_id, f.boq_item_id, f.wbs_node_id, f.transaction_type, 'material', f.description, f.quantity, f.unit,
         f.unit_cost, f.total_cost, f.reference_number, f.vendor_name, f.cost_date,
         case when f.transaction_type = 'invoice' then 'approved' else 'pending' end, f.currency, 1,
         'procurement_po', p_po_id, f.source_line_id, 'From purchase order (cost feed)'
    from _qs_cost_feed f
  on conflict (source_line_id, transaction_type) where source_type = 'procurement_po'
  do update set project_id = excluded.project_id, boq_item_id = excluded.boq_item_id, wbs_node_id = excluded.wbs_node_id,
                description = excluded.description, quantity = excluded.quantity, unit = excluded.unit,
                unit_cost = excluded.unit_cost, total_cost = excluded.total_cost,
                reference_number = excluded.reference_number, vendor_name = excluded.vendor_name,
                cost_date = excluded.cost_date, currency = excluded.currency, source_id = excluded.source_id,
                updated_at = now()
   where (c.project_id, c.boq_item_id, c.wbs_node_id, c.description, c.quantity, c.unit, c.unit_cost, c.total_cost,
          c.reference_number, c.vendor_name, c.cost_date, c.currency, c.source_id)
         is distinct from
         (excluded.project_id, excluded.boq_item_id, excluded.wbs_node_id, excluded.description, excluded.quantity,
          excluded.unit, excluded.unit_cost, excluded.total_cost, excluded.reference_number, excluded.vendor_name,
          excluded.cost_date, excluded.currency, excluded.source_id);
  get diagnostics v_k = row_count; v_n := v_n + v_k;

  perform set_config('dcos.cost_feed', '', true);
  return v_n;
end;
$$;
revoke all on function public.qs_cost_sync_po(uuid) from public, anon, authenticated;
comment on function public.qs_cost_sync_po(uuid) is
  'G3: bring one purchase order''s committed (po) and actual (delivery, invoice) rows in qs_cost_transactions up to date; returns rows changed.';

-- ── 3. Triggers: any change to an order, its lines or its invoices ───────────
create or replace function public.qs_cost_feed_trigger()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_new uuid;
  v_old uuid;
begin
  if tg_table_name = 'procurement_pos' then
    v_new := case when tg_op <> 'DELETE' then new.id end;
    v_old := case when tg_op <> 'INSERT' then old.id end;
  else
    v_new := case when tg_op <> 'DELETE' then new.po_id end;
    v_old := case when tg_op <> 'INSERT' then old.po_id end;
  end if;
  if v_new is not null then perform public.qs_cost_sync_po(v_new); end if;
  if v_old is not null and v_old is distinct from v_new then perform public.qs_cost_sync_po(v_old); end if;
  return null;
end;
$$;
revoke all on function public.qs_cost_feed_trigger() from public, anon, authenticated;

drop trigger if exists trg_procurement_pos_cost_feed on public.procurement_pos;
create trigger trg_procurement_pos_cost_feed
  after insert or update or delete on public.procurement_pos
  for each row execute function public.qs_cost_feed_trigger();

drop trigger if exists trg_procurement_po_items_cost_feed on public.procurement_po_items;
create trigger trg_procurement_po_items_cost_feed
  after insert or update or delete on public.procurement_po_items
  for each row execute function public.qs_cost_feed_trigger();

drop trigger if exists trg_procurement_invoice_matches_cost_feed on public.procurement_invoice_matches;
create trigger trg_procurement_invoice_matches_cost_feed
  after insert or update or delete on public.procurement_invoice_matches
  for each row execute function public.qs_cost_feed_trigger();

drop trigger if exists trg_account_ap_invoices_cost_feed on public.account_ap_invoices;
create trigger trg_account_ap_invoices_cost_feed
  after insert or update or delete on public.account_ap_invoices
  for each row execute function public.qs_cost_feed_trigger();

-- ── 4. Fed rows are changed through the order, not by hand ───────────────────
create or replace function public.qs_cost_feed_row_guard()
returns trigger
language plpgsql
as $$
begin
  if coalesce(current_setting('dcos.cost_feed', true), '') = 'on'
     or pg_trigger_depth() > 1   -- a foreign-key action (BOQ line or WBS node deleted, project deleted)
  then
    return coalesce(new, old);
  end if;
  if tg_op = 'INSERT' then
    if new.source_type is not null then
      raise exception 'Cost rows from purchase orders are written by the order itself.' using errcode = 'check_violation';
    end if;
    return new;
  end if;
  if old.source_type is not null then
    raise exception 'This cost comes from purchase order %. Change the order (or its receipts and invoices) instead.',
      coalesce(old.reference_number, old.source_id::text) using errcode = 'check_violation';
  end if;
  if tg_op = 'UPDATE' and new.source_type is not null then
    raise exception 'A cost row entered by hand can''t be marked as coming from a purchase order.' using errcode = 'check_violation';
  end if;
  return coalesce(new, old);
end;
$$;

drop trigger if exists trg_qs_cost_transactions_feed_guard on public.qs_cost_transactions;
create trigger trg_qs_cost_transactions_feed_guard
  before insert or update or delete on public.qs_cost_transactions
  for each row execute function public.qs_cost_feed_row_guard();

-- ── 5. Backfill every order ──────────────────────────────────────────────────
select public.qs_cost_sync_po(id) from public.procurement_pos;
