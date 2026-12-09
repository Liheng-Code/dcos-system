-- Project dashboard, All Projects view (doc 02-01-00-01, phase 1).
-- One read-only function replaces the client-side row downloads. SECURITY INVOKER so RLS decides
-- which projects each user sees. Additive: a function only, no table change.

create or replace function public.portfolio_summary(
  p_type    text default null,   -- tender | awarded | internal
  p_manager uuid default null
) returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  with p as (
    select pr.id, pr.project_code, pr.project_name, pr.project_type, pr.project_status,
           pr.contract_value, pr.currency, pr.progress_percentage, pr.created_at, pr.updated_at,
           d.tender_stage,
           coalesce(d.bid_price, d.estimated_value) as tender_value,
           d.bid_currency
    from public.projects pr
    left join public.project_precontract_details d on d.project_id = pr.id
    where (p_type is null or pr.project_type = p_type)
      and (p_manager is null or pr.project_manager_id = p_manager)
  )
  select jsonb_build_object(
    'kpis', (select jsonb_build_object(
        'total',            count(*),
        'tender',           count(*) filter (where project_type = 'tender'),
        'delivery',         count(*) filter (where project_type <> 'tender'),
        'active',           count(*) filter (where project_status = 'active'),
        'added_30d',        count(*) filter (where created_at >= now() - interval '30 days'),
        'avg_progress',     round(coalesce(avg(progress_percentage) filter (where project_status = 'active'), 0)::numeric, 1),
        'won',              count(*) filter (where tender_stage = 'awarded'),
        'lost',             count(*) filter (where tender_stage = 'unsuccessful')
      ) from p),
    'value_by_currency', coalesce((select jsonb_agg(jsonb_build_object('currency', c, 'contract_value', v) order by v desc)
        from (select coalesce(currency, 'USD') c, sum(contract_value) v
              from p where project_type <> 'tender' and project_status not in ('archived', 'draft')
                and contract_value is not null group by 1) x), '[]'::jsonb),
    'status_mix', coalesce((select jsonb_agg(jsonb_build_object('status', project_status, 'count', n) order by n desc)
        from (select project_status, count(*) n from p where project_type <> 'tender' group by 1) x), '[]'::jsonb),
    'pipeline', coalesce((select jsonb_agg(jsonb_build_object('stage', tender_stage, 'count', n, 'value', v, 'currency', cur))
        from (select tender_stage, count(*) n, sum(tender_value) v, min(bid_currency) cur
              from p where project_type = 'tender' and tender_stage is not null group by 1) x), '[]'::jsonb),
    'managers', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'name', m.full_name, 'projects', n) order by m.full_name)
        from (select project_manager_id, count(*) n from public.projects where project_manager_id is not null group by 1) x
        join public.profiles m on m.id = x.project_manager_id), '[]'::jsonb),
    'recent', coalesce((select jsonb_agg(to_jsonb(r))
        from (select id, project_code, project_name, project_type, project_status, tender_stage,
                     contract_value, currency, created_at, updated_at
              from p order by created_at desc limit 10) r), '[]'::jsonb)
  );
$$;

revoke execute on function public.portfolio_summary(text, uuid) from public, anon;
grant execute on function public.portfolio_summary(text, uuid) to authenticated;
