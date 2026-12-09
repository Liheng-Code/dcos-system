import { createClient } from "@/lib/supabase/client";
import { rpcFilterArgs, type PortfolioFilters } from "@/lib/portfolio-filters";

// Project dashboard, All Projects view: one RPC (portfolio_summary, security invoker, so RLS applies).
export interface PortfolioSummary {
  kpis: {
    total: number;
    tender: number;
    delivery: number;
    active: number;
    added_30d: number;
    avg_progress: number;
    won: number;
    lost: number;
  };
  value_by_currency: { currency: string; contract_value: number }[];
  managers: { id: string; name: string | null; projects: number }[];
  status_mix: { status: string; count: number }[];
  pipeline: { stage: string; count: number; value: number | null; currency: string | null }[];
  recent: {
    id: string;
    project_code: string;
    project_name: string;
    project_type: string;
    project_status: string;
    tender_stage: string | null;
    contract_value: number | null;
    currency: string | null;
    created_at: string;
  }[];
}

// The filter bar and the dashboard both ask for the same summary on a page load. Calls with the same filters inside
// a few seconds share one request, so the page makes one call instead of two (each costs a round trip on production).
const SHARE_MS = 3000;
const inFlight = new Map<string, { at: number; promise: Promise<PortfolioSummary> }>();

export function getPortfolioSummary(filters: PortfolioFilters = { type: null, manager: null }): Promise<PortfolioSummary> {
  const key = JSON.stringify(rpcFilterArgs(filters));
  const hit = inFlight.get(key);
  if (hit && Date.now() - hit.at < SHARE_MS) return hit.promise;
  const promise = (async () => {
    const { data, error } = await createClient().rpc("portfolio_summary" as never, rpcFilterArgs(filters) as never);
    if (error) throw new Error(error.message);
    return data as unknown as PortfolioSummary;
  })();
  inFlight.set(key, { at: Date.now(), promise });
  promise.catch(() => inFlight.delete(key)); // a failure must not be served again
  return promise;
}
