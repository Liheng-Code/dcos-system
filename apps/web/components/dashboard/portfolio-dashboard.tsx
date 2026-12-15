"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { ChartCard } from "@/components/dashboard/chart-card";
import { PortfolioHealthTable, usePortfolioHealth } from "@/components/dashboard/portfolio-health-table";
import { PortfolioHealthMap, PortfolioHealthMix } from "@/components/dashboard/portfolio-health-map";
import { PortfolioMoneyCard } from "@/components/dashboard/portfolio-money";
import { PortfolioAttention } from "@/components/dashboard/portfolio-attention";
import { KPICard } from "@/components/ui/kpi-card";
import { StatusPill, type DsStatus } from "@/components/ui/status-pill";
import { Skeleton } from "@/components/ui/skeleton";
import { CompanyProcessChart, DeliveryStatusDonut, STATUS_ORDER } from "@/components/dashboard/portfolio-process-charts";
import { getPortfolioSummary, type PortfolioSummary } from "@/lib/portfolio-summary-service";
import type { PortfolioFilters } from "@/lib/portfolio-filters";

// Project dashboard, All Projects view (doc 02-01-00-01, phase 1): headline numbers, the company
// process from first opportunity to closed project, the status mix and recently added projects.
// Every number links to the filtered project list behind it.

const LABEL: Record<string, string> = Object.fromEntries(STATUS_ORDER.map((s) => [s.status, s.label]));
const PILL: Record<string, DsStatus> = Object.fromEntries(STATUS_ORDER.map((s) => [s.status, s.pill]));

const money = (v: number, currency: string) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency, notation: "compact", maximumFractionDigits: 1 }).format(v);

const dateOnly = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });

export function PortfolioDashboard({ filters }: { filters: PortfolioFilters }) {
  const [data, setData] = useState<PortfolioSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const health = usePortfolioHealth(filters);

  useEffect(() => {
    let alive = true;
    getPortfolioSummary(filters)
      .then((d) => alive && setData(d))
      .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : "Could not load the portfolio summary"));
    return () => {
      alive = false;
    };
  }, [filters]);

  if (error) {
    return <div className="rounded-xl border border-line-strong bg-surface-card p-6 text-sm text-status-blocked-fg">{error}</div>;
  }

  const k = data?.kpis;
  const closed = k ? k.won + k.lost : 0;
  const winRate = k && closed > 0 ? Math.round((k.won / closed) * 100) : null;
  const value = data?.value_by_currency ?? [];

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
        {!k ? (
          Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="rounded-xl border border-border bg-card p-4">
              <Skeleton className="h-3 w-2/3" />
              <Skeleton className="mt-3 h-7 w-1/2" />
            </div>
          ))
        ) : (
          <>
            <KPICard label="Active projects" value={k.active} subtitle={`${k.delivery} in delivery`} href="/dashboard/projects?view=live&status=active" />
            <KPICard label="Tenders in pipeline" value={k.tender} href="/dashboard/projects?view=pipeline" />
            <KPICard
              label="Contract value"
              value={value.length ? money(value[0].contract_value, value[0].currency) : "-"}
              subtitle={value.length > 1 ? `+ ${value.length - 1} more currency` : "Awarded, not archived"}
              href="/dashboard/projects?view=live"
            />
            <KPICard label="Average progress" value={`${k.avg_progress}%`} subtitle="Active projects" href="/dashboard/projects?view=live&status=active" />
            <KPICard
              label="Win rate"
              value={winRate === null ? "-" : `${winRate}%`}
              subtitle={`${k.won} won, ${k.lost} lost`}
              href="/dashboard/projects?view=pipeline"
            />
            <KPICard label="Added, last 30 days" value={k.added_30d} href="/dashboard/projects" />
          </>
        )}
      </div>

      <CompanyProcessChart data={data} />

      <div className="grid gap-6 lg:grid-cols-3">
        <PortfolioHealthMap className="lg:col-span-2" data={health.data} error={health.error} />
        <PortfolioHealthMix data={health.data} error={health.error} />
      </div>

      <PortfolioHealthTable data={health.data} error={health.error} onRulesSaved={health.reload} />

      <div className="grid gap-6 lg:grid-cols-3">
        <PortfolioAttention className="lg:col-span-2" filters={filters} />
        <DeliveryStatusDonut data={data} />
      </div>

      <PortfolioMoneyCard filters={filters} />

      <div>
        <ChartCard
          title="Recently added"
          description="Newest 10 projects"
          loading={!data}
          empty={data?.recent.length === 0}
          emptyText="No projects yet"
          action={
            <Link
              href="/dashboard/projects?new=tender"
              className="inline-flex h-8 items-center gap-1 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Plus className="size-3.5" aria-hidden="true" /> Add project
            </Link>
          }
        >
          <ul className="divide-y divide-border">
            {data?.recent.map((p) => (
              <li key={p.id}>
                <Link href={`/dashboard/projects/${encodeURIComponent(p.project_code)}`} className="flex items-center gap-3 py-2 hover:bg-muted/40">
                  <span className="w-28 shrink-0 font-mono text-xs text-text-muted">{p.project_code}</span>
                  <span className="min-w-0 flex-1 truncate text-sm">{p.project_name}</span>
                  <span className="hidden text-xs text-text-muted sm:inline">{p.project_type === "tender" ? "Tender" : "Delivery"}</span>
                  <StatusPill status={PILL[p.project_status] ?? "draft"} label={LABEL[p.project_status] ?? p.project_status} size="sm" />
                  <span className="hidden w-24 shrink-0 text-right font-mono text-xs text-text-muted md:inline">{dateOnly(p.created_at)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </ChartCard>
      </div>
    </div>
  );
}
