"use client";

import { cn } from "@/lib/utils";
import { MetricTile, dsNumber, dsSigned } from "@/components/ui/metric-tile";
import type { BudgetSummary } from "@/lib/qs/qs-service";

// The one set of project cost figures (Budget, Committed, Actual, Forecast,
// Variance), shown on the QS Dashboard, Cost Dashboard and Budget & Variance so
// the three screens always agree. Budget = approved/locked BOQ lines only
// (isBaselineLine in lib/qs/qs-service.ts). Tiles are the DCOS Design System
// MetricTile (components/ui/metric-tile.tsx).

export { MetricTile, dsNumber, dsSigned };

const pct = (v: number) => <span className="font-mono tabular-nums">{v.toFixed(1)}%</span>;

export function CostSummaryCards({ summary, currency = "USD", className }: { summary: BudgetSummary; currency?: string; className?: string }) {
  const spentPct = summary.totalBudget > 0 ? (summary.totalActual / summary.totalBudget) * 100 : 0;
  const over = summary.variance < 0;
  return (
    <div className={cn("space-y-2", className)}>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <MetricTile label="Budget" value={dsNumber(summary.totalBudget)} unit={currency} caption="Approved and locked BOQ lines" />
        <MetricTile label="Committed" value={dsNumber(summary.totalCommitted)} unit={currency} caption={<>{pct(summary.committedPct)} of budget · POs</>} />
        <MetricTile label="Actual cost" value={dsNumber(summary.totalActual)} unit={currency} caption={<>{pct(spentPct)} of budget spent</>} />
        <MetricTile
          label="Forecast at completion"
          value={dsNumber(summary.totalForecast)}
          unit={currency}
          delta={summary.totalBudget > 0 ? dsSigned(summary.variance) : undefined}
          deltaTone={over ? "down" : summary.variance > 0 ? "up" : "neutral"}
          marker={over ? "blocked" : undefined}
          caption={
            summary.totalBudget > 0
              ? <>Variance <span className="font-mono tabular-nums">{dsSigned(summary.variancePct, 1)}%</span> against budget</>
              : "No approved budget yet"
          }
        />
      </div>
      {summary.excludedLineCount > 0 && (
        <p className="text-xs leading-[1.35] text-muted-foreground">
          <span className="font-mono tabular-nums">{summary.excludedLineCount}</span> BOQ line{summary.excludedLineCount === 1 ? "" : "s"}
          {" · "}
          <span className="font-mono tabular-nums">{dsNumber(summary.excludedBudget)} {currency}</span>
          {" · "}
          not approved or locked, so not counted in the budget
        </p>
      )}
      {(summary.unlinkedCommitted > 0 || summary.unlinkedActual > 0) && (
        <p className="text-xs leading-[1.35] text-muted-foreground">
          <span className="font-mono tabular-nums">{dsNumber(summary.unlinkedCommitted)} {currency}</span> committed
          {" · "}
          <span className="font-mono tabular-nums">{dsNumber(summary.unlinkedActual)} {currency}</span> actual
          {" · "}
          not tied to a BOQ line (orders raised without one): in the totals, not in any section
        </p>
      )}
    </div>
  );
}
