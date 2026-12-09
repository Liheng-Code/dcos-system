import { createClient } from "@/lib/supabase/client";
import { rpcFilterArgs, type PortfolioFilters } from "@/lib/portfolio-filters";

// Cross-project "needs attention" feed for the All Projects dashboard: portfolio_attention RPC
// (security invoker, so RLS applies; day limits come from portfolio_health_settings).
export interface AttentionFeedItem {
  kind: "approval" | "hse" | "tasks";
  label: string;
  level: "red" | "amber";
  id: string | null;
  project_id: string;
  project_code: string;
  project_name: string;
  ref: string | null;
  title: string | null;
  status: string;
  severity: string | null;
  age_days: number;
  count: number;
}

export interface AttentionFeed {
  total: number;
  red: number;
  amber: number;
  items: AttentionFeedItem[];
}

export async function getPortfolioAttention(limit = 20, filters: PortfolioFilters = { type: null, manager: null }): Promise<AttentionFeed> {
  const { data, error } = await createClient().rpc("portfolio_attention" as never, { p_limit: limit, ...rpcFilterArgs(filters) } as never);
  if (error) throw new Error(error.message);
  return data as unknown as AttentionFeed;
}

/** The page where the item is handled. The project is selected first, so the page opens on that project. */
export function attentionHref(i: AttentionFeedItem): string {
  if (i.kind === "hse") return "/dashboard/hse/incidents";
  if (i.kind === "tasks") return "/dashboard/tasks";
  switch (i.label) {
    case "Purchase request": return "/dashboard/procurement/pr";
    case "Purchase order": return "/dashboard/procurement/po";
    case "Progress claim": return "/dashboard/qs/claims";
    default: return "/dashboard/qs/variations";
  }
}

export function attentionDetail(i: AttentionFeedItem): string {
  if (i.kind === "tasks") return `${i.count} overdue task${i.count === 1 ? "" : "s"}, oldest ${i.age_days} days late`;
  const what = [i.ref, i.title].filter(Boolean).join(" · ");
  return i.kind === "hse" ? `${what}${i.severity ? ` (${i.severity})` : ""}, open ${i.age_days} days` : `${what}, waiting ${i.age_days} days`;
}
