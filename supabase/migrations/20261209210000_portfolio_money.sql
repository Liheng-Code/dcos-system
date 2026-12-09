-- Project dashboard, All Projects view, phase 4 (doc 02-01-00-01): the company money summary.
-- Security invoker, additive (a function only). Money is per currency, never converted or added across
-- currencies. A project counts only when the caller may view its QS claims (company or project scope, the same
-- rule as the claims policies), so people without QS access get allowed = false and an empty list.
-- Conventions follow the project S-curve: certified = certified_amount of certified and paid claims, paid = paid
-- claims, cost booked = QS cost transactions except purchase-order commitments (base_currency_amount, labelled
-- with the project currency), committed = purchase-order transactions.

create or replace function public.portfolio_money(
  p_months  integer default 6,
  p_manager uuid default null,
  p_type    text default null
) returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  with m as (
    select greatest(1, least(coalesce(p_months, 6), 24)) as n
  ),
  months as (
    select (date_trunc('month', current_date) - (g * interval '1 month'))::date as month
    from m, generate_series(0, (select n from m) - 1) g
  ),
  pj as (
    select p.id, coalesce(p.currency, 'USD') as currency, p.contract_value
    from public.projects p
    where p.project_type <> 'tender'
      and p.project_status in ('pending_approval', 'active', 'on_hold', 'completed')
      and (p_manager is null or p.project_manager_id = p_manager)
      and (p_type is null or p.project_type = p_type)
      and (public.qs_has_permission('qs', 'claims', 'view') or public.qs_has_project_permission('qs', 'claims', 'view', p.id))
  ),
  cur as (select distinct currency from pj),
  cl as (
    select pj.currency, q.status, coalesce(q.certified_amount, 0) as amt, q.paid_at
    from public.qs_progress_claims q join pj on pj.id = q.project_id
    where q.status in ('certified', 'paid')
  ),
  cs as (
    select pj.currency, t.transaction_type, coalesce(t.base_currency_amount, 0) as amt, t.cost_date
    from public.qs_cost_transactions t join pj on pj.id = t.project_id
  )
  select jsonb_build_object(
    'allowed', exists (select 1 from pj),
    'projects', (select count(*) from pj),
    'by_currency', coalesce((
      select jsonb_agg(jsonb_build_object(
        'currency', c.currency,
        'projects',       (select count(*) from pj where pj.currency = c.currency),
        'contract_value', coalesce((select sum(pj.contract_value) from pj where pj.currency = c.currency), 0),
        'certified',      coalesce((select sum(amt) from cl where cl.currency = c.currency), 0),
        'paid',           coalesce((select sum(amt) from cl where cl.currency = c.currency and cl.status = 'paid'), 0),
        'cost_booked',    coalesce((select sum(amt) from cs where cs.currency = c.currency and cs.transaction_type <> 'po'), 0),
        'committed',      coalesce((select sum(amt) from cs where cs.currency = c.currency and cs.transaction_type = 'po'), 0),
        'monthly', (
          select jsonb_agg(jsonb_build_object(
            'month', to_char(mo.month, 'YYYY-MM'),
            'received', coalesce((select sum(amt) from cl where cl.currency = c.currency and cl.status = 'paid'
                                    and date_trunc('month', cl.paid_at)::date = mo.month), 0),
            'cost', coalesce((select sum(amt) from cs where cs.currency = c.currency and cs.transaction_type <> 'po'
                                and date_trunc('month', cs.cost_date)::date = mo.month), 0)
          ) order by mo.month)
          from months mo)
      ) order by (select coalesce(sum(pj.contract_value), 0) from pj where pj.currency = c.currency) desc, c.currency)
      from cur c), '[]'::jsonb)
  );
$$;

revoke execute on function public.portfolio_money(integer, uuid, text) from public, anon;
grant execute on function public.portfolio_money(integer, uuid, text) to authenticated;
