// Filters of the All Projects dashboard (doc 02-01-00-01, phase 5). They live in the URL, so a filtered view
// can be bookmarked and shared: /dashboard?type=awarded&manager=<profile id>.

export const PORTFOLIO_TYPES = ["tender", "awarded", "internal"] as const;
export type PortfolioType = (typeof PORTFOLIO_TYPES)[number];

export interface PortfolioFilters {
  type: PortfolioType | null;
  manager: string | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parsePortfolioFilters(params: { get(name: string): string | null }): PortfolioFilters {
  const type = params.get("type");
  const manager = params.get("manager");
  return {
    type: (PORTFOLIO_TYPES as readonly string[]).includes(type ?? "") ? (type as PortfolioType) : null,
    manager: manager && UUID.test(manager) ? manager : null,
  };
}

/** Query string for the filters, merged into the current one so other parameters survive. Empty filters are removed. */
export function portfolioFilterQuery(current: URLSearchParams, f: PortfolioFilters): string {
  const next = new URLSearchParams(current.toString());
  if (f.type) next.set("type", f.type); else next.delete("type");
  if (f.manager) next.set("manager", f.manager); else next.delete("manager");
  return next.toString();
}

export const filtersKey = (f: PortfolioFilters) => `${f.type ?? "all"}|${f.manager ?? "all"}`;

/** RPC arguments: a filter that is not set is left out, so the function default (no filter) applies. */
export function rpcFilterArgs(f: PortfolioFilters): { p_type?: string; p_manager?: string } {
  return { ...(f.type ? { p_type: f.type } : {}), ...(f.manager ? { p_manager: f.manager } : {}) };
}
