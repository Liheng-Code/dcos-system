"use client";

import type { ReactNode } from "react";
import { CircleCheck, OctagonAlert, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ProjectOverviewData } from "@/lib/project/projects/overview-summary-service";
import type { Rag } from "@/lib/portfolio-health";

// Block A of the Overview cockpit (doc 02-01-00-02, phase O1): overall health with its reasons, then five tiles
// that each answer one question: how far, on time, on budget, paid, how much time is used. Each tile opens the tab
// that holds the detail. Health rules and limits are the All Projects ones (Rules dialog on the dashboard).

const RAG: Record<Rag, { label: string; color: string; fg: string; bg: string; Icon: typeof CircleCheck }> = {
  green: { label: "On track", color: "var(--status-ontrack-dot)", fg: "text-status-ontrack-fg", bg: "bg-status-ontrack-bg", Icon: CircleCheck },
  amber: { label: "At risk", color: "var(--status-atrisk-dot)", fg: "text-status-atrisk-fg", bg: "bg-status-atrisk-bg", Icon: TriangleAlert },
  red: { label: "Critical", color: "var(--status-blocked-dot)", fg: "text-status-blocked-fg", bg: "bg-status-blocked-bg", Icon: OctagonAlert },
};
const NEUTRAL = "var(--status-draft-dot)";

const compact = (v: number, currency?: string) =>
  new Intl.NumberFormat("en-US", currency ? { style: "currency", currency, notation: "compact", maximumFractionDigits: 1 } : { notation: "compact", maximumFractionDigits: 1 }).format(v);
const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const DAY_MS = 86_400_000;
const clamp = (v: number) => Math.min(100, Math.max(0, v));

function Tile({ label, onClick, children, title }: { label: string; onClick?: () => void; children: ReactNode; title?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      title={title}
      className="flex min-w-0 flex-col gap-1.5 rounded-lg border border-border bg-surface-card px-3 py-2.5 text-left transition-colors enabled:hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className="font-mono text-[11px] uppercase tracking-[0.09em] text-text-muted">{label}</span>
      {children}
    </button>
  );
}

function Big({ children, tone }: { children: ReactNode; tone?: Rag | null }) {
  return <span className={cn("font-mono text-xl font-semibold leading-none tabular-nums", tone ? RAG[tone].fg : "")}>{children}</span>;
}

function Sub({ children }: { children: ReactNode }) {
  return <span className="text-xs text-text-muted">{children}</span>;
}

/** A track with a filled bar and an optional marker line (planned, today). */
function Bullet({ fill, color, marker, label }: { fill: number; color: string; marker?: number | null; label: string }) {
  return (
    <span className="relative mt-0.5 block h-2.5 rounded-sm bg-muted" role="img" aria-label={label}>
      <span className="absolute inset-y-0 left-0 rounded-r-[4px]" style={{ width: `${clamp(fill)}%`, background: color }} />
      {marker != null && <span className="absolute -inset-y-1 w-0.5 -translate-x-1/2 rounded-full bg-text-body" style={{ left: `${clamp(marker)}%` }} />}
    </span>
  );
}

export function OverviewHealthHeader({ data, onOpenTab }: { data: ProjectOverviewData; onOpenTab: (tab: string) => void }) {
  const { summary: s, metrics: m, scurve, health } = data;
  const cur = s.project.currency;
  const overall = RAG[health.overall];
  const hasCurve = !!m && m.bac > 0;
  // colour an index only when it exists: a green "SPI -" would claim a result we do not have
  const spiTone = m?.spi != null ? health.schedule : null;
  const cpiTone = m?.cpi != null ? health.cost : null;

  // Time: contract dates first, else the programme's own start and finish.
  const start = s.project.start_date ?? scurve?.meta.start ?? null;
  const end = s.project.end_date ?? scurve?.meta.finish ?? null;
  const today = data.asOf;
  const elapsed = start && end && new Date(end) > new Date(start)
    ? clamp(((today - new Date(start).getTime()) / (new Date(end).getTime() - new Date(start).getTime())) * 100)
    : null;
  const programmeFinish = scurve?.meta.finish ?? null;
  const finishSlip = programmeFinish && s.project.end_date
    ? Math.round((new Date(programmeFinish).getTime() - new Date(s.project.end_date).getTime()) / DAY_MS)
    : null;

  const taskDonePct = s.tasks.total - s.tasks.cancelled > 0 ? (s.tasks.done / (s.tasks.total - s.tasks.cancelled)) * 100 : 0;

  return (
    <section className="rounded-xl border border-border bg-card p-4" aria-label="Project health">
      <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className={cn("inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-sm font-semibold", overall.bg, overall.fg)}>
          <overall.Icon className="size-4" aria-hidden="true" />
          {overall.label}
        </span>
        <span className="min-w-0 flex-1 text-sm text-text-muted">
          {health.reasons.length ? health.reasons.join(" · ") : "Schedule, cost, safety and approvals are all within the limits."}
        </span>
        <span className="text-[11px] text-text-faint">Same rules as the All Projects dashboard</span>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <Tile label="Progress" onClick={() => onOpenTab("scurve")} title="Open the S-curve">
          {hasCurve ? (
            <>
              <Big tone={spiTone}>{Math.round(m!.earnedPct)}%</Big>
              <Bullet fill={m!.earnedPct} color={spiTone ? RAG[spiTone].color : NEUTRAL} marker={m!.plannedPct}
                label={`Earned ${Math.round(m!.earnedPct)}%, planned ${Math.round(m!.plannedPct)}%`} />
              <Sub>earned · plan {Math.round(m!.plannedPct)}% today</Sub>
            </>
          ) : (
            <>
              <Big>{Math.round(taskDonePct)}%</Big>
              <Bullet fill={taskDonePct} color={NEUTRAL} label={`${s.tasks.done} of ${s.tasks.total} tasks done`} />
              <Sub>{s.tasks.done} of {s.tasks.total - s.tasks.cancelled} tasks done · no baseline yet</Sub>
            </>
          )}
        </Tile>

        <Tile label="Schedule" onClick={() => onOpenTab("scurve")} title="Open the S-curve">
          <Big tone={spiTone}>{m?.spi != null ? `SPI ${m.spi.toFixed(2)}` : "SPI -"}</Big>
          <Sub>
            {s.tasks.overdue > 0 ? <span className="text-status-blocked-fg">{s.tasks.overdue} task{s.tasks.overdue === 1 ? "" : "s"} overdue</span> : "No task overdue"}
            {s.health.delayed_tasks > 0 && ` · ${s.health.delayed_tasks} delayed or blocked`}
          </Sub>
          <Sub>
            {finishSlip != null
              ? finishSlip > 0 ? <span className="text-status-atrisk-fg">Programme ends {finishSlip} d after contract end</span>
                : `Programme ends ${Math.abs(finishSlip)} d before contract end`
              : programmeFinish ? `Programme finish ${day(programmeFinish)}` : "No programme dates yet"}
          </Sub>
        </Tile>

        <Tile label="Cost" onClick={() => onOpenTab("scurve")} title="Open the S-curve">
          <Big tone={cpiTone}>{m?.cpi != null ? `CPI ${m.cpi.toFixed(2)}` : "CPI -"}</Big>
          {hasCurve && m!.eac != null ? (
            <>
              <span className="flex flex-col gap-0.5" role="img" aria-label={`Budget ${compact(m!.bac, cur)}, forecast ${compact(m!.eac!, cur)}`}>
                {[{ v: m!.bac, c: "var(--chart-1)" }, { v: m!.eac!, c: cpiTone ? RAG[cpiTone].color : NEUTRAL }].map((b, i) => (
                  <span key={i} className="block h-1.5 rounded-r-[4px]" style={{ width: `${(b.v / Math.max(m!.bac, m!.eac!)) * 100}%`, background: b.c }} />
                ))}
              </span>
              <Sub>{compact(m!.bac, cur)} budget → {compact(m!.eac!, cur)} forecast</Sub>
            </>
          ) : (
            <Sub>{hasCurve ? `Budget ${compact(m!.bac, cur)} · no cost booked yet` : "No cost-loaded baseline yet"}</Sub>
          )}
        </Tile>

        {s.cash && (
          <Tile label="Cash" onClick={() => onOpenTab("payments")} title="Open certified claims">
            <Big>{compact(s.cash.certified, cur)}</Big>
            {s.cash.certified > 0 ? (
              <>
                <Bullet fill={(s.cash.paid / s.cash.certified) * 100} color="var(--status-ontrack-dot)" label={`Paid ${compact(s.cash.paid, cur)} of ${compact(s.cash.certified, cur)} certified`} />
                <Sub>
                  certified · {compact(s.cash.paid, cur)} paid
                  {s.project.contract_value ? ` · ${Math.round((s.cash.certified / s.project.contract_value) * 100)}% of contract` : ""}
                </Sub>
              </>
            ) : (
              <Sub>certified · no claim certified yet</Sub>
            )}
          </Tile>
        )}

        <Tile label="Time" onClick={() => onOpenTab("contract")} title="Open the contract">
          {elapsed != null ? (
            <>
              <Big>{Math.round(elapsed)}%</Big>
              <Bullet fill={elapsed} color="var(--chart-1)" marker={hasCurve ? m!.earnedPct : null}
                label={`${Math.round(elapsed)}% of the time used${hasCurve ? `, ${Math.round(m!.earnedPct)}% of the work earned` : ""}`} />
              <Sub>
                of time used{hasCurve ? ` · line = work earned` : ""} · {day(start!)} → {day(end!)}
              </Sub>
            </>
          ) : (
            <>
              <Big>-</Big>
              <Sub>{start ? `Started ${day(start)} · no end date set` : "No start or end date set"}</Sub>
            </>
          )}
        </Tile>
      </div>
    </section>
  );
}
