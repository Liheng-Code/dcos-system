"use client";

import { useState } from "react";
import { ChartCard } from "@/components/dashboard/chart-card";
import { useProject } from "@/components/dashboard/project-context";
import { cn } from "@/lib/utils";
import { moneyCompact } from "@/lib/portfolio-money-service";
import type { HealthRow } from "@/lib/portfolio-health-service";
import type { Rag } from "@/lib/portfolio-health";

// Charts for the All Projects Progress and Cost tabs (doc 02-01-00-01, section 7, phase C3). Same rows as the
// tables under them, same order (worst first). Each project row is a button that opens its own dashboard.

const LIMIT = 15;

const RAG: Record<Rag, { label: string; color: string; fg: string }> = {
  green: { label: "On track", color: "var(--status-ontrack-dot)", fg: "text-status-ontrack-fg" },
  amber: { label: "At risk", color: "var(--status-atrisk-dot)", fg: "text-status-atrisk-fg" },
  red: { label: "Critical", color: "var(--status-blocked-dot)", fg: "text-status-blocked-fg" },
};
const UNRATED = { label: "Not rated", color: "var(--status-draft-dot)", fg: "text-text-muted" };
const rag = (r: Rag | null) => (r ? RAG[r] : UNRATED);

function Swatch({ color, label, line }: { color: string; label: string; line?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span aria-hidden="true" className={line ? "h-3 w-0.5 rounded-full" : "size-2.5 rounded-[2px]"} style={{ background: color }} />
      {label}
    </span>
  );
}

function ProjectName({ r }: { r: HealthRow }) {
  return (
    <span className="min-w-0">
      <span className="block truncate text-sm font-medium">{r.name}</span>
      <span className="block font-mono text-[11px] text-text-muted">{r.code}</span>
    </span>
  );
}

function More({ shown, total }: { shown: number; total: number }) {
  if (total <= shown) return null;
  return <p className="mt-2 text-xs text-text-muted">Showing the worst {shown} of {total}. The table below lists every project.</p>;
}

/** Earned % as a bar, planned % as a marker line, one row per project, slowest schedule first. */
export function ProgressChart({ rows, loading }: { rows: HealthRow[]; loading: boolean }) {
  const { setSelectedProjectId } = useProject();
  const shown = rows.slice(0, LIMIT);
  return (
    <ChartCard
      title="Planned against earned"
      description="Bar = earned progress, line = where the plan says it should be today. The gap is how far behind or ahead each project is."
      loading={loading}
      empty={!loading && rows.length === 0}
      emptyText="No current delivery projects"
    >
      <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-text-muted">
        <Swatch color="var(--text-body)" label="Planned today" line />
        {(["green", "amber", "red"] as Rag[]).map((k) => (
          <Swatch key={k} color={RAG[k].color} label={`Earned, ${RAG[k].label.toLowerCase()}`} />
        ))}
      </div>
      <ul className="@container flex flex-col gap-1">
        {shown.map((r) => {
          const m = r.metrics;
          const h = rag(r.health.schedule);
          const earned = m ? Math.min(100, Math.max(0, m.earnedPct)) : 0;
          const planned = m ? Math.min(100, Math.max(0, m.plannedPct)) : 0;
          const gap = m ? Math.round(m.earnedPct - m.plannedPct) : null;
          return (
            <li key={r.id}>
              <button
                type="button"
                onClick={() => setSelectedProjectId(r.id)}
                title={m ? `${r.name}: earned ${Math.round(m.earnedPct)}%, planned ${Math.round(m.plannedPct)}%` : `${r.name}: no S-curve yet`}
                className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 @lg:grid-cols-[minmax(0,180px)_1fr_160px] rounded px-2 py-1.5 text-left hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ProjectName r={r} />
                {m ? (
                  <span className="relative order-last col-span-2 block h-4 rounded-sm bg-muted @lg:order-none @lg:col-span-1" aria-hidden="true">
                    <span className="absolute inset-y-0 left-0 rounded-r-[4px]" style={{ width: `${earned}%`, background: h.color }} />
                    <span className="absolute -inset-y-1 w-0.5 -translate-x-1/2 rounded-full bg-text-body" style={{ left: `${planned}%` }} />
                  </span>
                ) : (
                  <span className="order-last col-span-2 text-xs text-text-muted @lg:order-none @lg:col-span-1">No baseline or S-curve yet</span>
                )}
                <span className="text-right font-mono text-xs">
                  {m ? (
                    <>
                      <span className="block">
                        {Math.round(m.earnedPct)}% / {Math.round(m.plannedPct)}%
                      </span>
                      <span className={cn("block", h.fg)}>
                        {gap === 0 ? "on plan" : `${gap! > 0 ? "+" : ""}${gap} pts`} · {h.label}
                      </span>
                    </>
                  ) : (
                    <span className="text-text-muted">-</span>
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <More shown={shown.length} total={rows.length} />
    </ChartCard>
  );
}

/** Budget (BAC) against forecast at completion (EAC), per currency, lowest cost index first. */
export function CostChart({ rows, loading }: { rows: HealthRow[]; loading: boolean }) {
  const { setSelectedProjectId } = useProject();
  const currencies = [...new Set(rows.map((r) => r.currency))];
  const [picked, setPicked] = useState<string | null>(null);
  const cur = picked && currencies.includes(picked) ? picked : currencies[0];
  const inCur = rows.filter((r) => r.currency === cur);
  const shown = inCur.slice(0, LIMIT);
  const max = Math.max(1, ...shown.map((r) => Math.max(r.metrics?.bac ?? 0, r.metrics?.eac ?? 0)));
  const pct = (v: number) => `${Math.max(0, (v / max) * 100)}%`;

  return (
    <ChartCard
      title="Budget against forecast"
      description={`Upper bar = budget (BAC), lower bar = forecast cost at completion (EAC) at the current cost index. In ${cur ?? "-"}; currencies are never added together.`}
      loading={loading}
      empty={!loading && rows.length === 0}
      emptyText="No current delivery projects"
      action={
        currencies.length > 1 ? (
          <div role="group" aria-label="Currency" className="inline-flex rounded-md border border-border bg-muted/50 p-0.5">
            {currencies.map((c) => (
              <button
                key={c}
                type="button"
                aria-pressed={c === cur}
                onClick={() => setPicked(c)}
                className={cn(
                  "rounded px-2 py-1 font-mono text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  c === cur ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {c}
              </button>
            ))}
          </div>
        ) : undefined
      }
    >
      <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-text-muted">
        <Swatch color="var(--chart-1)" label="Budget (BAC)" />
        {(["green", "amber", "red"] as Rag[]).map((k) => (
          <Swatch key={k} color={RAG[k].color} label={`Forecast, ${RAG[k].label.toLowerCase()}`} />
        ))}
      </div>
      <ul className="@container flex flex-col gap-1">
        {shown.map((r) => {
          const m = r.metrics;
          const h = rag(r.health.cost);
          const over = m?.eac != null ? m.eac - m.bac : null;
          return (
            <li key={r.id}>
              <button
                type="button"
                onClick={() => setSelectedProjectId(r.id)}
                className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 @lg:grid-cols-[minmax(0,180px)_1fr_130px] rounded px-2 py-1.5 text-left hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ProjectName r={r} />
                {m && m.bac > 0 ? (
                  <span className="order-last col-span-2 flex flex-col gap-0.5 @lg:order-none @lg:col-span-1" aria-hidden="true">
                    <span className="block h-2.5 rounded-r-[4px]" style={{ width: pct(m.bac), background: "var(--chart-1)" }} />
                    {m.eac != null ? (
                      <span className="block h-2.5 rounded-r-[4px]" style={{ width: pct(m.eac), background: h.color }} />
                    ) : (
                      <span className="block text-[11px] leading-[10px] text-text-muted">no cost booked yet</span>
                    )}
                  </span>
                ) : (
                  <span className="order-last col-span-2 text-xs text-text-muted @lg:order-none @lg:col-span-1">No budget on the S-curve yet</span>
                )}
                <span className="text-right font-mono text-xs">
                  {m && m.bac > 0 ? (
                    <>
                      <span className="block">
                        {moneyCompact(m.bac, r.currency)} → {m.eac != null ? moneyCompact(m.eac, r.currency) : "-"}
                      </span>
                      <span className={cn("block", h.fg)}>
                        {over == null ? h.label : `${over > 0 ? "+" : ""}${moneyCompact(over, r.currency)} · ${h.label}`}
                      </span>
                    </>
                  ) : (
                    <span className="text-text-muted">-</span>
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <More shown={shown.length} total={inCur.length} />
    </ChartCard>
  );
}
