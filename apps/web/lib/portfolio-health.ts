// Project health rules for the All Projects dashboard (doc 02-01-00-01). Pure logic: the thresholds come
// from portfolio_health_settings (admins edit them), the numbers from portfolio_health() and the S-curve.

export type Rag = "green" | "amber" | "red";

export interface HealthSettings {
  spi_amber: number;
  spi_red: number;
  cpi_amber: number;
  cpi_red: number;
  delayed_pct_amber: number;
  delayed_pct_red: number;
  approval_days_amber: number;
  approval_days_red: number;
  hse_open_amber: number;
  hse_open_red: number;
}

export interface HealthInput {
  spi: number | null;
  cpi: number | null;
  tasks: number;
  delayedTasks: number;
  hseOpen: number;
  oldestPendingDays: number;
  pendingApprovals: number;
}

export interface HealthResult {
  schedule: Rag | null;
  cost: Rag | null;
  hse: Rag;
  approvals: Rag;
  overall: Rag;
  /** One short line per dimension that is not green, for the tooltip. */
  reasons: string[];
}

const ORDER: Record<Rag, number> = { green: 0, amber: 1, red: 2 };

export const worst = (...vals: (Rag | null)[]): Rag =>
  vals.reduce<Rag>((acc, v) => (v && ORDER[v] > ORDER[acc] ? v : acc), "green");

/** Higher is better (SPI, CPI): below the red limit is red, below the amber limit is amber. */
function lowIsBad(v: number, amber: number, red: number): Rag {
  return v < red ? "red" : v < amber ? "amber" : "green";
}

/** Higher is worse (delayed share, open incidents, waiting days): at or above the limit. */
function highIsBad(v: number, amber: number, red: number): Rag {
  return v >= red ? "red" : v >= amber ? "amber" : "green";
}

export function assessHealth(input: HealthInput, s: HealthSettings): HealthResult {
  const reasons: string[] = [];
  const delayedPct = input.tasks > 0 ? (input.delayedTasks / input.tasks) * 100 : 0;

  const spiRag = input.spi == null ? null : lowIsBad(input.spi, s.spi_amber, s.spi_red);
  const delayRag = input.tasks > 0 ? highIsBad(delayedPct, s.delayed_pct_amber, s.delayed_pct_red) : null;
  const schedule = spiRag === null && delayRag === null ? null : worst(spiRag, delayRag);
  if (spiRag && spiRag !== "green") reasons.push(`Schedule index ${input.spi!.toFixed(2)}`);
  if (delayRag && delayRag !== "green") reasons.push(`${input.delayedTasks} of ${input.tasks} tasks delayed or blocked`);

  const cost = input.cpi == null ? null : lowIsBad(input.cpi, s.cpi_amber, s.cpi_red);
  if (cost && cost !== "green") reasons.push(`Cost index ${input.cpi!.toFixed(2)}`);

  const hse = highIsBad(input.hseOpen, s.hse_open_amber, s.hse_open_red);
  if (hse !== "green") reasons.push(`${input.hseOpen} open HSE incident${input.hseOpen === 1 ? "" : "s"}`);

  const approvals = input.pendingApprovals > 0 ? highIsBad(input.oldestPendingDays, s.approval_days_amber, s.approval_days_red) : "green";
  if (approvals !== "green") reasons.push(`Approval waiting ${input.oldestPendingDays} days`);

  return { schedule, cost, hse, approvals, overall: worst(schedule, cost, hse, approvals), reasons };
}
