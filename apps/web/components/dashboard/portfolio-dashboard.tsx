"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { ChartCard } from "@/components/dashboard/chart-card";
import { PortfolioHealthTable } from "@/components/dashboard/portfolio-health-table";
import { PortfolioMoneyCard } from "@/components/dashboard/portfolio-money";
import { PortfolioAttention } from "@/components/dashboard/portfolio-attention";
import { KPICard } from "@/components/ui/kpi-card";
import { StatusPill, type DsStatus } from "@/components/ui/status-pill";
import { Skeleton } from "@/components/ui/skeleton";
import { STAGE_PATH } from "@/lib/qs/tender-lifecycle";
import { getPortfolioSummary, type PortfolioSummary } from "@/lib/portfolio-summary-service";
import type { PortfolioFilters } from "@/lib/portfolio-filters";

// Project dashboard, All Projects view (doc 02-01-00-01, phase 1): headline numbers, the company
// process from first opportunity to closed project, the status mix and recently added projects.
// Every number links to the filtered project list behind it.

const STATUS_ORDER: { status: string; label: string; pill: DsStatus }[] = [
  { status: "pending_approval", label: "Pending approval", pill: "atrisk" },
  { status: "active", label: "Active", pill: "live" },
  { status: "on_hold", label: "On hold", pill: "blocked" },
  { status: "completed", label: "Completed", pill: "complete" },
  { status: "archived", label: "Archived", pill: "draft" },
  { status: "draft", label: "Draft", pill: "draft" },
];

const LABEL: Record<string, string> = Object.fromEntries(STATUS_ORDER.map((s) => [s.status, s.label]));
const PILL: Record<string, DsStatus> = Object.fromEntries(STATUS_ORDER.map((s) => [s.status, s.pill]));

const money = (v: number, currency: string) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency, notation: "compact", maximumFractionDigits: 1 }).format(v);

const dateOnly = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });

interface Step {
  key: string;
  label: string;
  count: number;
  value?: string;
  href: string;
  group: "pre" | "post";
}

function buildSteps(d: PortfolioSummary): Step[] {
  const pipe = new Map(d.pipeline.map((p) => [p.stage, p]));
  const staged = d.pipeline.reduce((n, p) => n + p.count, 0);
  const steps: Step[] = [];
  const noStage = d.kpis.tender - staged;
  if (noStage > 0) steps.push({ key: "none", label: "No stage yet", count: noStage, href: "/dashboard/projects?view=pipeline", group: "pre" });
  for (const s of STAGE_PATH) {
    const p = pipe.get(s.stage);
    steps.push({
      key: s.stage,
      label: s.label,
      count: p?.count ?? 0,
      value: p?.value ? money(p.value, p.currency ?? "USD") : undefined,
      href: `/dashboard/projects?view=pipeline&status=${s.stage}`,
      group: "pre",
    });
  }
  const mix = new Map(d.status_mix.map((m) => [m.status, m.count]));
  for (const s of ["pending_approval", "active", "on_hold", "completed", "archived"]) {
    steps.push({ key: s, label: LABEL[s], count: mix.get(s) ?? 0, href: `/dashboard/projects?view=live&status=${s}`, group: "post" });
  }
  return steps;
}

export function PortfolioDashboard({ filters }: { filters: PortfolioFilters }) {
  const [data, setData] = useState<PortfolioSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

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
  const steps = data ? buildSteps(data) : [];
  const mixTotal = data ? data.status_mix.reduce((n, m) => n + m.count, 0) : 0;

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

      <ChartCard title="Company process" description="From first opportunity to closed project. Click a step to open its projects." loading={!data}>
        <div className="flex flex-col gap-3 xl:flex-row xl:items-stretch">
          {(["pre", "post"] as const).map((group) => (
            <div key={group} className="min-w-0 flex-1">
              <p className="mb-2 text-xs font-medium uppercase tracking-wide text-text-muted">
                {group === "pre" ? "Tender pipeline" : "Delivery"}
              </p>
              <ol className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-3 2xl:grid-cols-5">
                {steps
                  .filter((s) => s.group === group)
                  .map((s) => (
                    <li key={s.key}>
                      <Link
                        href={s.href}
                        className="block rounded-md border border-border bg-surface-card px-3 py-2 transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <span className="block truncate text-xs text-text-muted">{s.label}</span>
                        <span className="block font-mono text-xl font-semibold">{s.count}</span>
                        {s.value && <span className="block font-mono text-xs text-text-muted">{s.value}</span>}
                      </Link>
                    </li>
                  ))}
              </ol>
            </div>
          ))}
        </div>
      </ChartCard>

      <PortfolioHealthTable filters={filters} />

      <div className="grid gap-6 lg:grid-cols-3">
        <PortfolioAttention className="lg:col-span-2" filters={filters} />
        <ChartCard title="Delivery status" description="Awarded and internal projects" loading={!data} empty={mixTotal === 0} emptyText="No delivery projects yet">
          <ul className="flex flex-col gap-3">
            {STATUS_ORDER.map(({ status, label, pill }) => {
              const n = data?.status_mix.find((m) => m.status === status)?.count ?? 0;
              if (n === 0) return null;
              return (
                <li key={status}>
                  <Link href={`/dashboard/projects?view=live&status=${status}`} className="group flex flex-col gap-1">
                    <span className="flex items-center justify-between text-sm">
                      <StatusPill status={pill} label={label} size="sm" />
                      <span className="font-mono">{n}</span>
                    </span>
                    <span className="h-1.5 overflow-hidden rounded-sm bg-muted">
                      <span className="block h-full bg-primary" style={{ width: `${(n / mixTotal) * 100}%` }} />
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </ChartCard>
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
