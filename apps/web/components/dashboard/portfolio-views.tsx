"use client";

import { useEffect, useMemo, useState } from "react";
import { ChartCard } from "@/components/dashboard/chart-card";
import { useProject } from "@/components/dashboard/project-context";
import { StatusPill } from "@/components/ui/status-pill";
import { getPortfolioHealth, type HealthRow, type PortfolioHealth } from "@/lib/portfolio-health-service";
import { getPortfolioMoney, moneyCompact } from "@/lib/portfolio-money-service";
import type { Rag } from "@/lib/portfolio-health";
import type { PortfolioFilters } from "@/lib/portfolio-filters";
import { downloadCsv } from "@/lib/csv-export";
import { portfolioCsvName, portfolioCsvRows, type PortfolioExportKind } from "@/lib/portfolio-export";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CostChart, ProgressChart } from "@/components/dashboard/portfolio-tab-charts";

// All Projects versions of the Cost and Progress tabs (doc 02-01-00-01, phase 4; charts above the tables, phase C3). One row per current delivery
// project, from the same data as the health table. Clicking a row opens that project's own dashboard.

function useHealth(filters: PortfolioFilters) {
  const [data, setData] = useState<PortfolioHealth | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    getPortfolioHealth(filters)
      .then((d) => alive && setData(d))
      .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : "Could not load the projects"));
    return () => {
      alive = false;
    };
  }, [filters]);
  return { data, error };
}

const TONE: Record<Rag, string> = { green: "text-text-body", amber: "text-status-atrisk-fg", red: "text-status-blocked-fg" };
const idx = (v: number | null) => (v == null ? "-" : v.toFixed(2));

function Table({ head, rows, right }: { head: string[]; rows: React.ReactNode[][]; right?: number[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[760px] text-left text-sm">
        <thead>
          <tr className="border-b border-border text-xs uppercase tracking-wide text-text-muted">
            {head.map((h, i) => (
              <th key={h} className={`px-3 py-2 font-medium ${right?.includes(i) ? "text-right" : ""}`}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">{rows.map((cells, r) => (
          <tr key={r} className="hover:bg-muted/40">
            {cells.map((c, i) => <td key={i} className={`px-3 py-2 ${right?.includes(i) ? "text-right font-mono text-xs" : ""}`}>{c}</td>)}
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}

function ExportButton({ kind, rows }: { kind: PortfolioExportKind; rows: HealthRow[] }) {
  return (
    <Button variant="outline" size="sm" onClick={() => downloadCsv(portfolioCsvName(kind), portfolioCsvRows(kind, rows))} disabled={rows.length === 0}>
      <Download aria-hidden="true" /> Export
    </Button>
  );
}

function ProjectButton({ r }: { r: HealthRow }) {
  const { setSelectedProjectId } = useProject();
  return (
    <button type="button" onClick={() => setSelectedProjectId(r.id)} className="text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <span className="block font-medium">{r.name}</span>
      <span className="block font-mono text-xs text-text-muted">{r.code}</span>
    </button>
  );
}

export function PortfolioProgressView({ filters }: { filters: PortfolioFilters }) {
  const { data, error } = useHealth(filters);
  const rows = useMemo(() => [...(data?.rows ?? [])].sort((a, b) => (a.spi ?? 9) - (b.spi ?? 9) || a.name.localeCompare(b.name)), [data]);
  return (
    <div className="flex flex-col gap-6">
      {!error && <ProgressChart rows={rows} loading={!data} />}
      <ChartCard
      title="Progress by project"
      description="Planned against earned progress at each project's data date, slowest schedule first. Click a project for its own dashboard."
      loading={!data && !error}
      empty={!!data && rows.length === 0}
      emptyText="No current delivery projects"
      action={<ExportButton kind="progress" rows={rows} />}
    >
      {error ? (
        <p className="text-sm text-status-blocked-fg">{error}</p>
      ) : (
        <Table
          head={["Project", "Status", "Task progress", "Planned", "Earned", "SPI", "Delayed tasks"]}
          right={[2, 3, 4, 5, 6]}
          rows={rows.map((r) => [
            <ProjectButton key="p" r={r} />,
            <StatusPill key="s" status={r.health.schedule === "red" ? "blocked" : r.health.schedule === "amber" ? "atrisk" : "ontrack"} label={r.health.schedule === null ? "Not rated" : undefined} size="sm" />,
            `${Math.round(r.progress)}%`,
            r.metrics ? `${Math.round(r.metrics.plannedPct)}%` : "-",
            r.metrics ? `${Math.round(r.metrics.earnedPct)}%` : "-",
            <span key="i" className={r.health.schedule ? TONE[r.health.schedule] : ""}>{idx(r.spi)}</span>,
            `${r.delayedTasks}/${r.tasks}`,
          ])}
        />
      )}
      </ChartCard>
    </div>
  );
}

export function PortfolioCostView({ filters }: { filters: PortfolioFilters }) {
  const { data, error } = useHealth(filters);
  const [allowed, setAllowed] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true;
    getPortfolioMoney(1, filters).then((m) => alive && setAllowed(m.allowed)).catch(() => alive && setAllowed(false));
    return () => {
      alive = false;
    };
  }, [filters]);
  const rows = useMemo(() => [...(data?.rows ?? [])].sort((a, b) => (a.cpi ?? 9) - (b.cpi ?? 9) || a.name.localeCompare(b.name)), [data]);

  if (allowed === false) {
    return (
      <div className="rounded-xl border border-dashed border-line-strong bg-surface-card py-12 text-center text-sm text-text-muted">
        Cost figures are shown to people who can view QS claims. Ask an administrator for access if you need them.
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-6">
      {!error && <CostChart rows={rows} loading={!data || allowed === null} />}
      <ChartCard
      title="Cost by project"
      description="Budget, cost booked and forecast per project, in each project's own currency, lowest cost index first. Click a project for its own dashboard."
      loading={(!data && !error) || allowed === null}
      empty={!!data && rows.length === 0}
      emptyText="No current delivery projects"
      action={<ExportButton kind="cost" rows={rows} />}
    >
      {error ? (
        <p className="text-sm text-status-blocked-fg">{error}</p>
      ) : (
        <Table
          head={["Project", "Cost", "Budget (BAC)", "Earned", "Cost booked", "Forecast (EAC)", "Variance", "CPI"]}
          right={[2, 3, 4, 5, 6, 7]}
          rows={rows.map((r) => {
            const m = r.metrics;
            return [
              <ProjectButton key="p" r={r} />,
              <StatusPill key="s" status={r.health.cost === "red" ? "blocked" : r.health.cost === "amber" ? "atrisk" : "ontrack"} label={r.health.cost === null ? "Not rated" : undefined} size="sm" />,
              m ? moneyCompact(m.bac, r.currency) : "-",
              m ? moneyCompact(m.ev, r.currency) : "-",
              m ? moneyCompact(m.ac, r.currency) : "-",
              m?.eac != null ? moneyCompact(m.eac, r.currency) : "-",
              m ? moneyCompact(m.cv, r.currency) : "-",
              <span key="c" className={r.health.cost ? TONE[r.health.cost] : ""}>{idx(r.cpi)}</span>,
            ];
          })}
        />
      )}
      </ChartCard>
    </div>
  );
}
