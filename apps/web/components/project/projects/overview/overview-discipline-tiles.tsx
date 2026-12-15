"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { ChartCard } from "@/components/dashboard/chart-card";
import { useProject } from "@/components/dashboard/project-context";
import { cn } from "@/lib/utils";
import type { ProjectOverviewData } from "@/lib/project/projects/overview-summary-service";

// Block D of the Overview cockpit (doc 02-01-00-02): one tile per discipline, a headline, one small chart and a link
// to the module where the work is done. Phase O2: Planning and Site. Data: project_overview_summary().

const DAY_MS = 86_400_000;
const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const short = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const daysBetween = (from: number, iso: string) => Math.round((new Date(iso).getTime() - from) / DAY_MS);

export function Fact({ label, value, tone }: { label: string; value: ReactNode; tone?: "bad" | "warn" | null }) {
  return (
    <div className="min-w-0">
      <dt className="truncate text-[11px] text-text-muted">{label}</dt>
      <dd className={cn("font-mono text-lg font-semibold tabular-nums", tone === "bad" && "text-status-blocked-fg", tone === "warn" && "text-status-atrisk-fg")}>{value}</dd>
    </div>
  );
}

export function OpenLink({ href, projectId, children }: { href: string; projectId: string; children: ReactNode }) {
  const { setSelectedProjectId } = useProject();
  return (
    <Link
      href={href}
      onClick={() => setSelectedProjectId(projectId)}
      className="inline-flex h-8 items-center rounded-md border border-border px-3 text-xs font-medium hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {children}
    </Link>
  );
}

const STATUS = [
  { key: "done", label: "Done", color: "var(--status-ontrack-dot)" },
  { key: "in_progress", label: "In progress", color: "var(--chart-1)" },
  { key: "blocked", label: "Blocked", color: "var(--status-blocked-dot)" },
  { key: "not_started", label: "Not started", color: "var(--status-draft-dot)" },
] as const;

export function PlanningTile({ data }: { data: ProjectOverviewData }) {
  const { summary: s, asOf } = data;
  const p = s.planning;
  const total = p.done + p.in_progress + p.blocked + p.not_started;

  return (
    <ChartCard
      title="Planning"
      description="Tasks by status, what is due and the next milestones"
      empty={total === 0}
      emptyText="No programme yet. Build the WBS or generate the programme from the BOQ."
      action={<OpenLink href="/dashboard/planning/gantt" projectId={s.project.id}>Open programme</OpenLink>}
    >
      <div className="flex flex-col gap-4">
        <div>
          <div className="flex h-3 w-full gap-0.5 overflow-hidden rounded-sm" role="img"
            aria-label={STATUS.map((x) => `${p[x.key]} ${x.label.toLowerCase()}`).join(", ")}>
            {STATUS.filter((x) => p[x.key] > 0).map((x) => (
              <span key={x.key} className="block h-full min-w-1" style={{ flexGrow: p[x.key], flexBasis: 0, background: x.color }} />
            ))}
          </div>
          <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-text-muted">
            {STATUS.map((x) => (
              <li key={x.key} className="inline-flex items-center gap-1.5">
                <span aria-hidden="true" className="size-2.5 rounded-[2px]" style={{ background: x.color }} />
                {x.label} <span className="font-mono text-text-body">{p[x.key]}</span>
              </li>
            ))}
          </ul>
        </div>

        <dl className="grid grid-cols-3 gap-3">
          <Fact label="Overdue" value={s.tasks.overdue} tone={s.tasks.overdue > 0 ? "bad" : null} />
          <Fact label="Due in 14 d" value={p.due_14d} />
          <Fact label="Late start" value={p.late_start} tone={p.late_start > 0 ? "warn" : null} />
        </dl>

        <div>
          <div className="mb-1.5 flex items-baseline justify-between gap-2">
            <p className="text-xs font-medium uppercase tracking-wide text-text-muted">Next milestones</p>
            {p.milestones_overdue > 0 && <span className="text-xs text-status-blocked-fg">{p.milestones_overdue} overdue</span>}
          </div>
          {p.milestones_total === 0 ? (
            <p className="text-xs text-text-muted">
              No milestones set.{" "}
              <Link href="/dashboard/planning/milestones" className="underline hover:text-foreground">Add contract milestones</Link>
            </p>
          ) : p.milestones.length === 0 ? (
            <p className="text-xs text-text-muted">No milestone ahead; all {p.milestones_total} are done or past.</p>
          ) : (
            <ul className="divide-y divide-border">
              {p.milestones.map((m, i) => {
                const left = daysBetween(asOf, m.date);
                return (
                  <li key={`${m.name}-${i}`} className="flex items-center gap-3 py-1.5 text-sm">
                    <span aria-hidden="true" className="size-2 rotate-45 bg-chart-1" />
                    <span className="min-w-0 flex-1 truncate">{m.name}</span>
                    <span className="hidden text-[11px] text-text-muted sm:inline">{m.source === "contract" ? "Contract" : "Programme"}</span>
                    <span className="w-24 shrink-0 text-right font-mono text-xs">
                      {short(m.date)}
                      <span className={cn("block text-[11px]", left <= 7 ? "text-status-atrisk-fg" : "text-text-muted")}>
                        {left <= 0 ? "today" : `in ${left} d`}
                      </span>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </ChartCard>
  );
}

export function SiteTile({ data }: { data: ProjectOverviewData }) {
  const { summary: s, asOf } = data;
  const site = s.site;
  // 30 cells, oldest first; a cell per calendar day, filled when a report exists
  const byDate = new Map(site.days.map((d) => [d.date, d]));
  const today = new Date(asOf);
  const cells = Array.from({ length: 30 }, (_, i) => {
    const d = new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate() - (29 - i)));
    const iso = d.toISOString().slice(0, 10);
    return { iso, hit: byDate.get(iso) ?? null };
  });
  const maxWorkers = Math.max(1, ...site.days.map((d) => d.workers));
  const reportDays = site.days.length;
  const workers = site.days.reduce((a, d) => a + d.workers, 0);
  const silentFor = site.last_report_date ? -daysBetween(asOf, site.last_report_date) : null;
  const silent = site.units_active > 0 && (silentFor == null || silentFor > 2);

  return (
    <ChartCard
      title="Site"
      description="Daily reports and workers on site, last 30 days"
      action={<OpenLink href="/dashboard/site/daily-reporting" projectId={s.project.id}>Open daily reports</OpenLink>}
    >
      <div className="@container flex flex-col gap-4">
        <dl className="grid grid-cols-3 gap-3">
          <Fact label="Report days" value={`${reportDays}/30`} />
          <Fact label="Workers/day" value={reportDays ? Math.round(workers / reportDays) : "-"} />
          <Fact label="Units active" value={site.units_active} />
        </dl>

        <div>
          <div className="flex h-16 items-end gap-0.5" role="img"
            aria-label={reportDays ? `${reportDays} of the last 30 days have a daily report; up to ${maxWorkers} workers a day` : "No daily report in the last 30 days"}>
            {cells.map((c) => (
              <span key={c.iso} title={c.hit ? `${day(c.iso)}: ${c.hit.reports} report${c.hit.reports === 1 ? "" : "s"}, ${c.hit.workers} workers` : `${day(c.iso)}: no report`}
                className="flex h-full min-w-0 flex-1 flex-col justify-end">
                {c.hit ? (
                  <span className="block rounded-t-[2px] bg-chart-1" style={{ height: `${Math.max(8, (c.hit.workers / maxWorkers) * 100)}%` }} />
                ) : (
                  <span className="block h-0.5 rounded-full bg-muted" />
                )}
              </span>
            ))}
          </div>
          <div className="mt-1 flex justify-between font-mono text-[10px] text-text-muted">
            <span>{short(cells[0].iso)}</span>
            <span className="hidden @md:inline">bar = workers reported · flat = no report</span>
            <span>{short(cells[29].iso)}</span>
          </div>
        </div>

        <p className={cn("text-xs", silent ? "text-status-atrisk-fg" : "text-text-muted")}>
          {site.last_report_date
            ? `Last report ${day(site.last_report_date)}${silentFor != null && silentFor > 0 ? `, ${silentFor} day${silentFor === 1 ? "" : "s"} ago` : ", today"}.`
            : "No daily report yet."}
          {site.units_active === 0 && " No reporting unit is set up for this project."}
        </p>
      </div>
    </ChartCard>
  );
}
