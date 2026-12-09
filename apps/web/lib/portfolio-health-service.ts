import { createClient } from "@/lib/supabase/client";
import { rpcFilterArgs, type PortfolioFilters } from "@/lib/portfolio-filters";
import { getProjectScurve } from "@/lib/project-scurve-service";
import { scurveMetrics } from "@/lib/project-scurve";
import { assessHealth, type HealthResult, type HealthSettings } from "@/lib/portfolio-health";

// Project health table for the All Projects dashboard: counts from the portfolio_health RPC (security
// invoker, so RLS applies), SPI and CPI from the project S-curve, rules from portfolio_health_settings.

interface HealthRowRaw {
  id: string;
  project_code: string;
  project_name: string;
  project_status: string;
  currency: string | null;
  contract_value: number | null;
  progress: number | string;
  manager: string | null;
  tasks: number;
  delayed_tasks: number;
  hse_open: number;
  pending_approvals: number;
  oldest_pending_days: number;
}

export interface HealthRow {
  id: string;
  code: string;
  name: string;
  status: string;
  manager: string | null;
  currency: string;
  contractValue: number | null;
  progress: number;
  spi: number | null;
  cpi: number | null;
  tasks: number;
  delayedTasks: number;
  hseOpen: number;
  pendingApprovals: number;
  oldestPendingDays: number;
  /** From the project S-curve at the data date; null when it could not be read. */
  metrics: { bac: number; ev: number; pv: number; ac: number; eac: number | null; cv: number; plannedPct: number; earnedPct: number } | null;
  health: HealthResult;
}

export interface PortfolioHealth {
  settings: HealthSettings;
  rows: HealthRow[];
}

export async function getPortfolioHealth(filters: PortfolioFilters = { type: null, manager: null }): Promise<PortfolioHealth> {
  const db = createClient();
  const { data, error } = await db.rpc("portfolio_health" as never, rpcFilterArgs(filters) as never);
  if (error) throw new Error(error.message);
  const raw = data as unknown as { settings: HealthSettings; projects: HealthRowRaw[] };

  // one failing project must not empty the table: its indexes stay unrated
  const curves = await Promise.allSettled(raw.projects.map((p) => getProjectScurve(db, p.id, "month")));

  const rows = raw.projects.map((p, i): HealthRow => {
    const c = curves[i];
    const m = c.status === "fulfilled" ? scurveMetrics(c.value) : null;
    const spi = m?.spi ?? null;
    const cpi = m?.cpi ?? null;
    const row = {
      id: p.id,
      code: p.project_code,
      name: p.project_name,
      status: p.project_status,
      manager: p.manager,
      currency: p.currency ?? "USD",
      contractValue: p.contract_value == null ? null : Number(p.contract_value),
      progress: Number(p.progress),
      spi,
      cpi,
      tasks: Number(p.tasks),
      delayedTasks: Number(p.delayed_tasks),
      hseOpen: Number(p.hse_open),
      pendingApprovals: Number(p.pending_approvals),
      oldestPendingDays: Number(p.oldest_pending_days),
    };
    const metrics = m ? { bac: m.bac, ev: m.ev, pv: m.pv, ac: m.ac, eac: m.eac, cv: m.cv, plannedPct: m.plannedPct, earnedPct: m.earnedPct } : null;
    return { ...row, metrics, health: assessHealth({ ...row }, raw.settings) };
  });
  return { settings: raw.settings, rows };
}

export async function saveHealthSettings(s: HealthSettings): Promise<void> {
  const { data, error } = await createClient()
    .from("portfolio_health_settings" as never)
    .update(s as never)
    .eq("id", true)
    .select("id");
  if (error) throw new Error(error.message);
  // RLS hides the row from non-admins: no error, no rows
  if (!data || (data as unknown[]).length === 0) throw new Error("Only an administrator can change the health rules");
}
