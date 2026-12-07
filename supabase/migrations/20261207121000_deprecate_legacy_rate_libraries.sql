-- Retire the legacy rate libraries that duplicated the Cost & Rate Library (dwl_*).
--
-- Their screens now redirect to the Cost Item Library (/dashboard/qs/dwl-cost-items)
-- and no app code, database function or view reads them. The tables and their data
-- are kept; this migration only marks them deprecated. Dropping them is a later,
-- separate decision (tender_price_list.source_unit_rate_id still references
-- unit_rate_library, with no rows using it at the time of writing).
--
-- Additive only.

comment on table public.unit_rate_library is
  'DEPRECATED 2026-12-07: replaced by the Cost & Rate Library (dwl_resources, dwl_resource_prices, dwl assemblies). Read-only history; do not build on it.';

comment on table public.cost_libraries is
  'DEPRECATED 2026-12-07: per-sector cost libraries replaced by the Cost & Rate Library (dwl_*). Kept for history; do not build on it.';

comment on table public.rate_libraries is
  'DEPRECATED 2026-12-07: no reader in the app; replaced by the Cost & Rate Library (dwl_*). Kept for history; do not build on it.';
