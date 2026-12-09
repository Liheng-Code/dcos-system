import type { HealthRow } from "@/lib/portfolio-health-service";

// CSV rows for the All Projects tables (doc 02-01-00-01, phase 5). Plain numbers, no currency symbols, so the
// file opens cleanly in a spreadsheet; the currency has its own column. Money is never added across currencies.

export type PortfolioExportKind = "health" | "cost" | "progress";

const n = (v: number | null | undefined, d = 2) => (v == null || !Number.isFinite(v) ? "" : v.toFixed(d));
const label = { green: "On track", amber: "At risk", red: "Critical" } as const;

export function portfolioCsvRows(kind: PortfolioExportKind, rows: HealthRow[]): string[][] {
  const base = (r: HealthRow) => [r.code, r.name, r.status, r.manager ?? ""];
  if (kind === "health") {
    return [
      ["Code", "Project", "Status", "Manager", "Health", "Reasons", "Progress %", "SPI", "CPI", "Delayed tasks", "Tasks", "Open HSE", "Pending approvals", "Oldest approval days", "Currency", "Contract value"],
      ...rows.map((r) => [
        ...base(r), label[r.health.overall], r.health.reasons.join("; "), n(r.progress, 1), n(r.spi), n(r.cpi),
        String(r.delayedTasks), String(r.tasks), String(r.hseOpen), String(r.pendingApprovals), String(r.oldestPendingDays),
        r.currency, n(r.contractValue),
      ]),
    ];
  }
  if (kind === "cost") {
    return [
      ["Code", "Project", "Status", "Manager", "Currency", "Budget (BAC)", "Earned", "Cost booked", "Forecast (EAC)", "Variance", "CPI"],
      ...rows.map((r) => [...base(r), r.currency, n(r.metrics?.bac), n(r.metrics?.ev), n(r.metrics?.ac), n(r.metrics?.eac), n(r.metrics?.cv), n(r.cpi)]),
    ];
  }
  return [
    ["Code", "Project", "Status", "Manager", "Task progress %", "Planned %", "Earned %", "SPI", "Delayed tasks", "Tasks"],
    ...rows.map((r) => [...base(r), n(r.progress, 1), n(r.metrics?.plannedPct, 1), n(r.metrics?.earnedPct, 1), n(r.spi), String(r.delayedTasks), String(r.tasks)]),
  ];
}

export function portfolioCsvName(kind: PortfolioExportKind, date = new Date()): string {
  return `projects-${kind}-${date.toISOString().slice(0, 10)}.csv`;
}
