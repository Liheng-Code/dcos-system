"use client";

import { ChartCard } from "@/components/dashboard/chart-card";
import { Fact, OpenLink } from "@/components/project/projects/overview/overview-discipline-tiles";
import type { ProjectOverviewData } from "@/lib/project/projects/overview-summary-service";

// Block D of the Overview cockpit, phase O4 (doc 02-01-00-02): Design, Document control, QA/QC and HSE tiles.
// Each shows only when the project has records for it (the scorecard lists the rest as not in use yet).
// Data: project_overview_summary().

const DAY_MS = 86_400_000;
const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

interface Part { label: string; value: number; color: string }

/** One horizontal bar split by status, with its legend. */
function StackBar({ title, parts }: { title: string; parts: Part[] }) {
  const total = parts.reduce((a, p) => a + p.value, 0);
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-2">
        <p className="text-xs font-medium uppercase tracking-wide text-text-muted">{title}</p>
        <span className="font-mono text-xs text-text-muted">{total}</span>
      </div>
      {total === 0 ? (
        <div className="h-3 rounded-sm bg-muted" aria-label={`No ${title.toLowerCase()}`} />
      ) : (
        <div className="flex h-3 w-full gap-0.5 overflow-hidden rounded-sm" role="img"
          aria-label={`${title}: ${parts.map((p) => `${p.value} ${p.label.toLowerCase()}`).join(", ")}`}>
          {parts.filter((p) => p.value > 0).map((p) => (
            <span key={p.label} className="block h-full min-w-1" style={{ flexGrow: p.value, flexBasis: 0, background: p.color }} />
          ))}
        </div>
      )}
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-text-muted">
        {parts.map((p) => (
          <li key={p.label} className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="size-2.5 rounded-[2px]" style={{ background: p.color }} />
            {p.label} <span className="font-mono text-text-body">{p.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const C = {
  good: "var(--status-ontrack-dot)",
  review: "var(--chart-1)",
  warn: "var(--status-atrisk-dot)",
  bad: "var(--status-blocked-dot)",
  draft: "var(--status-draft-dot)",
};

export function DesignTile({ data }: { data: ProjectOverviewData }) {
  const { drawings: d, rfis: r } = data.summary.design;
  return (
    <ChartCard
      title="Design"
      description="Drawings by status and RFIs"
      action={<OpenLink href="/dashboard/design" projectId={data.summary.project.id}>Open design</OpenLink>}
    >
      <div className="flex flex-col gap-4">
        <StackBar title="Drawings" parts={[
          { label: "Approved", value: d.approved, color: C.good },
          { label: "In review", value: d.in_review, color: C.review },
          { label: "Draft", value: d.draft, color: C.draft },
          { label: "Rejected", value: d.rejected, color: C.bad },
        ]} />
        <dl className="grid grid-cols-3 gap-3">
          <Fact label="RFIs open" value={r.open} />
          <Fact label="RFIs overdue" value={r.overdue} tone={r.overdue > 0 ? "bad" : null} />
          <Fact label="RFIs answered" value={r.answered} />
        </dl>
        {r.overdue > 0 && (
          <p className="text-xs text-status-atrisk-fg">Oldest overdue RFI is {r.overdue_days} day{r.overdue_days === 1 ? "" : "s"} past its due date.</p>
        )}
      </div>
    </ChartCard>
  );
}

export function DocumentsTile({ data }: { data: ProjectOverviewData }) {
  const { docs, submittals: sub, transmittals: tr } = data.summary.documents;
  const overdue = docs.overdue + sub.overdue;
  const days = Math.max(docs.overdue_days, sub.overdue_days);
  return (
    <ChartCard
      title="Document control"
      description="Documents and submittals with the consultant"
      action={<OpenLink href="/dashboard/documents" projectId={data.summary.project.id}>Open documents</OpenLink>}
    >
      <div className="flex flex-col gap-4">
        <StackBar title="Documents" parts={[
          { label: "Approved", value: docs.approved, color: C.good },
          { label: "In review", value: docs.in_review, color: C.review },
          { label: "Draft", value: docs.draft, color: C.draft },
          { label: "Rejected", value: docs.rejected, color: C.bad },
        ]} />
        {sub.total > 0 && (
          <StackBar title="Submittals" parts={[
            { label: "Approved", value: sub.approved, color: C.good },
            { label: "In review", value: sub.in_review, color: C.review },
            { label: "Revise", value: sub.revise, color: C.warn },
          ]} />
        )}
        <dl className="grid grid-cols-3 gap-3">
          <Fact label="Overdue" value={overdue} tone={overdue > 0 ? "bad" : null} />
          <Fact label="Transmittals" value={tr.sent} />
          <Fact label="Not acknowledged" value={tr.ack_overdue} tone={tr.ack_overdue > 0 ? "warn" : null} />
        </dl>
        {overdue > 0 && (
          <p className="text-xs text-status-atrisk-fg">Oldest is {days} day{days === 1 ? "" : "s"} past the consultant&apos;s due date.</p>
        )}
      </div>
    </ChartCard>
  );
}

export function QaqcTile({ data }: { data: ProjectOverviewData }) {
  const { irs, ncrs } = data.summary.qaqc;
  const sev = [
    { label: "Critical", value: ncrs.open_critical, color: C.bad },
    { label: "Major", value: ncrs.open_major, color: C.warn },
    { label: "Minor", value: ncrs.open_minor, color: C.draft },
  ];
  const maxSev = Math.max(1, ...sev.map((x) => x.value));
  return (
    <ChartCard
      title="QA/QC"
      description="Inspection results and open NCRs by severity"
      action={<OpenLink href="/dashboard/qaqc" projectId={data.summary.project.id}>Open QA/QC</OpenLink>}
    >
      <div className="flex flex-col gap-4">
        <StackBar title="Inspection requests" parts={[
          { label: "Passed", value: irs.passed, color: C.good },
          { label: "Pending", value: irs.pending, color: C.review },
          { label: "Failed", value: irs.failed, color: C.bad },
        ]} />
        <div>
          <div className="mb-1.5 flex items-baseline justify-between gap-2">
            <p className="text-xs font-medium uppercase tracking-wide text-text-muted">Open NCRs</p>
            <span className="font-mono text-xs text-text-muted">{ncrs.open} open · {ncrs.closed} closed</span>
          </div>
          <ul className="flex flex-col gap-1.5" aria-label="Open NCRs by severity">
            {sev.map((x) => (
              <li key={x.label} className="grid grid-cols-[64px_1fr_32px] items-center gap-2 text-xs">
                <span className="text-text-muted">{x.label}</span>
                <span className="block h-2.5" aria-hidden="true">
                  {x.value > 0 && <span className="block h-full rounded-[2px]" style={{ width: `${(x.value / maxSev) * 100}%`, background: x.color }} />}
                </span>
                <span className="text-right font-mono">{x.value}</span>
              </li>
            ))}
          </ul>
        </div>
        {ncrs.overdue > 0 && (
          <p className="text-xs text-status-atrisk-fg">
            {ncrs.overdue} NCR{ncrs.overdue === 1 ? "" : "s"} past the close-out date, oldest {ncrs.overdue_days} day{ncrs.overdue_days === 1 ? "" : "s"}.
          </p>
        )}
      </div>
    </ChartCard>
  );
}

export function HseTile({ data }: { data: ProjectOverviewData }) {
  const { incidents: inc, observations: obs, permits: pm, toolbox: tb } = data.summary.hse;
  const since = inc.last_date ? Math.max(0, Math.round((data.asOf - new Date(inc.last_date).getTime()) / DAY_MS)) : null;
  return (
    <ChartCard
      title="HSE"
      description="Incidents, observations, permits and toolbox talks"
      action={<OpenLink href="/dashboard/hse" projectId={data.summary.project.id}>Open HSE</OpenLink>}
    >
      <div className="flex flex-col gap-4">
        <div className="flex items-baseline gap-3">
          <span className="font-mono text-3xl font-semibold tabular-nums">{since ?? "-"}</span>
          <span className="text-sm text-text-muted">
            {since == null ? "no incident recorded" : `day${since === 1 ? "" : "s"} since the last incident (${day(inc.last_date!)})`}
          </span>
        </div>
        <dl className="grid grid-cols-3 gap-3">
          <Fact label="Incidents open" value={inc.open} tone={inc.open > 0 ? "bad" : null} />
          <Fact label="Serious (all time)" value={inc.serious} tone={inc.serious > 0 ? "warn" : null} />
          <Fact label="Observations open" value={obs.open} tone={obs.open > 0 ? "warn" : null} />
          <Fact label="Permits in force" value={pm.in_force} />
          <Fact label="Ending in 7 d" value={pm.ending_7d} tone={pm.ending_7d > 0 ? "warn" : null} />
          <Fact label="Toolbox, 30 d" value={tb.last_30d} />
        </dl>
        <p className="text-xs text-text-muted">
          {tb.last_date ? `Last toolbox talk ${day(tb.last_date)}.` : "No toolbox talk recorded."}
        </p>
      </div>
    </ChartCard>
  );
}
