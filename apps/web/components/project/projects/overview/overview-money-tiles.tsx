"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { ChartCard } from "@/components/dashboard/chart-card";
import { useProject } from "@/components/dashboard/project-context";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { ProjectOverviewData } from "@/lib/project/projects/overview-summary-service";
import type { Rag } from "@/lib/portfolio-health";

// Block D of the Overview cockpit, phase O3 (doc 02-01-00-02): the money tiles. Commercial (contract, variations,
// certified, paid as a ladder), Cost (budget, committed, actual, forecast) and Procurement (PR to delivery).
// Replaces the Overview's old commercial strip. Data: project_overview_summary() and the project S-curve.

const RAG_COLOR: Record<Rag, string> = {
  green: "var(--status-ontrack-dot)",
  amber: "var(--status-atrisk-dot)",
  red: "var(--status-blocked-dot)",
};
const money = (v: number, currency: string) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(v);
const day = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
const pct = (v: number, of: number) =>
  `${Math.max(0, Math.min(100, (v / of) * 100))}%`;

interface Rung {
  label: ReactNode;
  value: string;
  /** Bar start and end, in the tile's own units. */
  from: number;
  to: number;
  color: string;
  dashed?: boolean;
  note?: ReactNode;
}

/** Horizontal bars on one scale; a bar may float (from > 0) to show an addition, as in a waterfall. */
function Ladder({
  rungs,
  max,
  label,
}: {
  rungs: Rung[];
  max: number;
  label: string;
}) {
  return (
    <ul className="@container flex flex-col gap-2" aria-label={label}>
      {rungs.map((r, i) => (
        <li
          key={i}
          className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 @md:grid-cols-[140px_1fr_96px]"
        >
          <span className="min-w-0 truncate text-xs text-text-muted">
            {r.label}
          </span>
          <span
            className="relative order-last col-span-2 block h-3 @md:order-none @md:col-span-1"
            aria-hidden="true"
          >
            {r.to > r.from && (
              <span
                className={cn(
                  "absolute inset-y-0 rounded-[3px]",
                  r.dashed && "border border-dashed bg-transparent",
                )}
                style={{
                  left: pct(r.from, max),
                  width: `calc(${pct(Math.max(0, r.to - r.from), max)} + ${r.to > r.from ? 2 : 0}px)`,
                  background: r.dashed ? undefined : r.color,
                  borderColor: r.dashed ? r.color : undefined,
                }}
              />
            )}
          </span>
          <span className="text-right font-mono text-xs">
            {r.value}
            {r.note && (
              <span className="block text-[11px] text-text-muted">
                {r.note}
              </span>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}

function OpenLink({
  href,
  projectId,
  children,
}: {
  href: string;
  projectId: string;
  children: ReactNode;
}) {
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

function Fact({
  label,
  value,
  tone,
}: {
  label: string;
  value: ReactNode;
  tone?: "bad" | "warn" | null;
}) {
  return (
    <div className="min-w-0">
      <dt className="truncate text-[11px] text-text-muted">{label}</dt>
      <dd
        className={cn(
          "font-mono text-lg font-semibold tabular-nums",
          tone === "bad" && "text-status-blocked-fg",
          tone === "warn" && "text-status-atrisk-fg",
        )}
      >
        {value}
      </dd>
    </div>
  );
}

const label = (s: string) => s.replace(/_/g, " ");

export function CommercialTile({
  data,
  onOpenTab,
}: {
  data: ProjectOverviewData;
  onOpenTab: (tab: string) => void;
}) {
  const { summary: s } = data;
  const c = s.cash;
  const cur = s.project.currency;
  const cv = s.project.contract_value;

  if (!c) {
    return (
      <ChartCard
        title="Commercial"
        description="Contract, variations, certified and paid"
      >
        <p className="text-sm text-text-muted">
          Commercial figures are shown to people who can view QS claims on this
          project.
        </p>
      </ChartCard>
    );
  }
  const base = cv ?? 0;
  const revised = base + c.vo_approved_amount;
  const max = Math.max(1, revised + c.vo_pending_amount, c.certified);
  const rungs: Rung[] = [
    {
      label: "Contract value",
      value: cv == null ? "not set" : money(base, cur),
      from: 0,
      to: base,
      color: "var(--chart-1)",
    },
    {
      label: `+ Approved VOs (${c.vo_approved_count})`,
      value: money(c.vo_approved_amount, cur),
      from: base,
      to: revised,
      color: "var(--chart-5)",
    },
    {
      label: "= Revised contract",
      value: money(revised, cur),
      from: 0,
      to: revised,
      color: "var(--chart-1)",
    },
    {
      label: `Pending VOs (${c.vo_pending_count})`,
      value: money(c.vo_pending_amount, cur),
      from: revised,
      to: revised + c.vo_pending_amount,
      color: "var(--chart-5)",
      dashed: true,
    },
    {
      label: `Certified (${c.claims} claim${c.claims === 1 ? "" : "s"})`,
      value: money(c.certified, cur),
      from: 0,
      to: c.certified,
      color: "var(--status-ontrack-dot)",
      note:
        revised > 0
          ? `${Math.round((c.certified / revised) * 100)}% of revised`
          : undefined,
    },
    {
      label: "Paid",
      value: money(c.paid, cur),
      from: 0,
      to: c.paid,
      color: "var(--status-ontrack-dot)",
      note:
        c.certified - c.paid > 0
          ? `${money(c.certified - c.paid, cur)} unpaid`
          : undefined,
    },
  ];
  const latest = c.latest_claim;
  const nothing =
    cv == null &&
    c.vo_approved_count + c.vo_pending_count === 0 &&
    c.claims === 0 &&
    !latest;

  return (
    <ChartCard
      title="Commercial"
      description="From contract value through variations to certified and paid"
      action={
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => onOpenTab("variations")}
          >
            Variations
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => onOpenTab("claims")}
          >
            Claims
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-3">
        {cv == null && (
          <p className="text-xs text-status-atrisk-fg">
            Contract value is not set.{" "}
            <button
              type="button"
              className="underline"
              onClick={() => onOpenTab("settings")}
            >
              Set it in Settings
            </button>
          </p>
        )}
        {nothing ? (
          <p className="text-sm text-text-muted">No variation or claim yet.</p>
        ) : (
          <>
            <Ladder
              rungs={rungs}
              max={max}
              label="Contract value, approved and pending variations, certified and paid"
            />
            <p className="text-xs text-text-muted">
              {latest ? (
                <>
                  Latest claim: IPC {latest.number},{" "}
                  <span className="capitalize">{label(latest.status)}</span>
                  {latest.period_end
                    ? `, period to ${day(latest.period_end)}`
                    : ""}
                  .
                </>
              ) : (
                "No claim yet."
              )}{" "}
              Dashed bar = pending, not yet in the contract.
            </p>
          </>
        )}
      </div>
    </ChartCard>
  );
}

export function CostTile({ data }: { data: ProjectOverviewData }) {
  const { summary: s, metrics: m, scurve, health } = data;
  const cur = scurve?.meta.currency ?? s.project.currency;
  const budget = Number(scurve?.meta.budget_total ?? 0);
  const has = !!m && (budget > 0 || m.bac > 0);
  const tone = m?.cpi != null ? health.cost : null;
  const max = has
    ? Math.max(1, budget, m!.bac, m!.committed, m!.ac, m!.eac ?? 0)
    : 1;
  const rungs: Rung[] = has
    ? [
        {
          label: "Budget",
          value: money(budget, cur),
          from: 0,
          to: budget,
          color: "var(--chart-1)",
        },
        {
          label: "Baseline (BAC)",
          value: money(m!.bac, cur),
          from: 0,
          to: m!.bac,
          color: "var(--chart-1)",
          note:
            budget > 0 && Math.abs(budget - m!.bac) > budget * 0.005
              ? "differs from budget"
              : undefined,
        },
        {
          label: "Committed (POs)",
          value: money(m!.committed, cur),
          from: 0,
          to: m!.committed,
          color: "var(--status-draft-dot)",
        },
        {
          label: "Actual cost",
          value: money(m!.ac, cur),
          from: 0,
          to: m!.ac,
          color: "var(--chart-5)",
        },
        {
          label: "Forecast (EAC)",
          value: m!.eac == null ? "-" : money(m!.eac, cur),
          from: 0,
          to: m!.eac ?? 0,
          color: tone ? RAG_COLOR[tone] : "var(--status-draft-dot)",
          note:
            m!.eac == null
              ? "no cost yet"
              : m!.vac != null
                ? `${m!.vac >= 0 ? "under" : "over"} by ${money(Math.abs(m!.vac), cur)}`
                : undefined,
        },
      ]
    : [];

  return (
    <ChartCard
      title="Cost"
      description="Budget against what is committed, spent and forecast"
      empty={!has}
      emptyText="No budget on the programme yet. Generate the programme from the BOQ so activities carry cost."
      action={
        <OpenLink href="/dashboard/qs/evm" projectId={s.project.id}>
          Open cost control
        </OpenLink>
      }
    >
      <div className="flex flex-col gap-3">
        <Ladder
          rungs={rungs}
          max={max}
          label="Budget, baseline, committed, actual cost and forecast"
        />
        <dl className="grid grid-cols-3 gap-3">
          <Fact
            label="Cost index (CPI)"
            value={m?.cpi != null ? m.cpi.toFixed(2) : "-"}
            tone={tone === "red" ? "bad" : tone === "amber" ? "warn" : null}
          />
          <Fact
            label="Spent of budget"
            value={
              budget > 0 && m ? `${Math.round((m.ac / budget) * 100)}%` : "-"
            }
          />
          <Fact
            label="Committed of budget"
            value={
              budget > 0 && m
                ? `${Math.round((m.committed / budget) * 100)}%`
                : "-"
            }
          />
        </dl>
      </div>
    </ChartCard>
  );
}

export function ProcurementTile({ data }: { data: ProjectOverviewData }) {
  const { summary: s } = data;
  const { prs, pos, waiting } = s.procurement;
  const steps = [
    {
      label: "PRs raised",
      n: prs.total - prs.draft,
      note: prs.draft ? `+${prs.draft} draft` : undefined,
    },
    { label: "PRs approved", n: prs.approved },
    {
      label: "POs issued",
      n: pos.open + pos.part_delivered + pos.delivered,
      note:
        pos.draft + pos.in_approval
          ? `+${pos.draft + pos.in_approval} not issued`
          : undefined,
    },
    {
      label: "Delivered",
      n: pos.delivered,
      note: pos.part_delivered ? `+${pos.part_delivered} in part` : undefined,
    },
  ];
  const max = Math.max(1, ...steps.map((x) => x.n));
  const empty = prs.total === 0 && pos.total === 0;

  return (
    <ChartCard
      title="Procurement"
      description="From purchase request to delivery"
      empty={empty}
      emptyText="No purchase request or order on this project yet."
      action={
        <OpenLink href="/dashboard/procurement/pr" projectId={s.project.id}>
          Open procurement
        </OpenLink>
      }
    >
      <div className="flex flex-col gap-3">
        <Ladder
          rungs={steps.map((x) => ({
            label: x.label,
            value: String(x.n),
            from: 0,
            to: x.n,
            color: "var(--chart-1)",
            note: x.note,
          }))}
          max={max}
          label={steps.map((x) => `${x.label} ${x.n}`).join(", ")}
        />
        <dl className="grid grid-cols-3 gap-3">
          <Fact
            label="Waiting approval"
            value={waiting.count}
            tone={
              waiting.count > 0 &&
              waiting.oldest_days > s.settings.approval_days_red
                ? "bad"
                : waiting.count > 0 &&
                    waiting.oldest_days > s.settings.approval_days_amber
                  ? "warn"
                  : null
            }
          />
          <Fact
            label="Oldest wait"
            value={waiting.count ? `${waiting.oldest_days} d` : "-"}
          />
          <Fact
            label="Late deliveries"
            value={pos.late}
            tone={pos.late > 0 ? "bad" : null}
          />
        </dl>
        {prs.returned > 0 && (
          <p className="text-xs text-text-muted">
            {prs.returned} PR{prs.returned === 1 ? "" : "s"} returned or
            rejected.
          </p>
        )}
      </div>
    </ChartCard>
  );
}
