-- Project dashboard, All Projects view, phase 2 (doc 02-01-00-01): the project health table.
-- portfolio_health_settings holds the red/amber rules (one row, editable by admins).
-- portfolio_health() returns one row of numbers per current delivery project; the app adds SPI/CPI
-- from the project S-curve and applies the rules. Additive: one table and one function.

create table if not exists public.portfolio_health_settings (
  id                   boolean primary key default true check (id),   -- one row only
  spi_amber            numeric not null default 0.95 check (spi_amber > 0),
  spi_red              numeric not null default 0.85 check (spi_red > 0),
  cpi_amber            numeric not null default 0.95 check (cpi_amber > 0),
  cpi_red              numeric not null default 0.85 check (cpi_red > 0),
  delayed_pct_amber    numeric not null default 10 check (delayed_pct_amber >= 0),
  delayed_pct_red      numeric not null default 25 check (delayed_pct_red >= 0),
  approval_days_amber  integer not null default 7 check (approval_days_amber >= 0),
  approval_days_red    integer not null default 14 check (approval_days_red >= 0),
  hse_open_amber       integer not null default 1 check (hse_open_amber >= 0),
  hse_open_red         integer not null default 3 check (hse_open_red >= 0),
  updated_at           timestamptz not null default now(),
  updated_by           uuid references public.profiles(id) on delete set null,
  constraint phs_spi_order check (spi_red <= spi_amber),
  constraint phs_cpi_order check (cpi_red <= cpi_amber),
  constraint phs_delayed_order check (delayed_pct_red >= delayed_pct_amber),
  constraint phs_approval_order check (approval_days_red >= approval_days_amber),
  constraint phs_hse_order check (hse_open_red >= hse_open_amber)
);

insert into public.portfolio_health_settings (id) values (true) on conflict do nothing;

alter table public.portfolio_health_settings enable row level security;

drop policy if exists "Authenticated read portfolio health settings" on public.portfolio_health_settings;
create policy "Authenticated read portfolio health settings"
  on public.portfolio_health_settings for select to authenticated using (true);

drop policy if exists "Admins update portfolio health settings" on public.portfolio_health_settings;
create policy "Admins update portfolio health settings"
  on public.portfolio_health_settings for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

create or replace function public.portfolio_health_settings_touch()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end $$;

drop trigger if exists trg_portfolio_health_settings_touch on public.portfolio_health_settings;
create trigger trg_portfolio_health_settings_touch
  before update on public.portfolio_health_settings
  for each row execute function public.portfolio_health_settings_touch();

create or replace function public.portfolio_health(
  p_manager uuid default null,
  p_type    text default null     -- awarded | internal (tenders are never listed)
) returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  select jsonb_build_object(
    'settings', (select to_jsonb(s) - 'id' - 'updated_by' from public.portfolio_health_settings s limit 1),
    'projects', coalesce((
      select jsonb_agg(to_jsonb(r) order by r.project_name)
      from (
        select pr.id, pr.project_code, pr.project_name, pr.project_status, pr.currency, pr.contract_value,
               coalesce(pr.progress_percentage, 0) as progress, pr.data_date,
               m.full_name as manager,
               (select count(*) from public.wbs_tasks t where t.project_id = pr.id) as tasks,
               (select count(*) from public.wbs_tasks t where t.project_id = pr.id
                  and t.delay_status in ('delayed', 'blocked')) as delayed_tasks,
               (select count(*) from public.hse_incidents h where h.project_id = pr.id
                  and h.status in ('reported', 'investigating')) as hse_open,
               w.n as pending_approvals,
               coalesce(w.oldest_days, 0) as oldest_pending_days
        from public.projects pr
        left join public.profiles m on m.id = pr.project_manager_id
        cross join lateral (
          select count(*)::int as n,
                 max(floor(extract(epoch from now() - at) / 86400))::int as oldest_days
          from (
            select coalesce(x.status_changed_at, x.created_at) as at from public.procurement_prs x
              where x.project_id = pr.id and x.approval_status in ('submitted', 'under_budget_review')
            union all
            select coalesce(x.submitted_at, x.created_at) from public.procurement_pos x
              where x.project_id = pr.id and x.status = 'submitted'
            union all
            select coalesce(x.submitted_at, x.created_at) from public.qs_progress_claims x
              where x.project_id = pr.id and x.status in ('internal_review', 'pm_endorsed', 'submitted')
            union all
            select coalesce(x.submitted_at, x.created_at) from public.qs_variation_orders x
              where x.project_id = pr.id and x.status = 'submitted'
          ) q
        ) w
        where pr.project_type <> 'tender'
          and pr.project_status in ('pending_approval', 'active', 'on_hold')
          and (p_manager is null or pr.project_manager_id = p_manager)
          and (p_type is null or pr.project_type = p_type)
      ) r
    ), '[]'::jsonb)
  );
$$;

revoke execute on function public.portfolio_health(uuid, text) from public, anon;
grant execute on function public.portfolio_health(uuid, text) to authenticated;
