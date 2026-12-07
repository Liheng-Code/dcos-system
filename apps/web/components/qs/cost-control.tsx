"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Loader2, RefreshCw, TrendingUp,
} from "lucide-react";
import { ProjectScurveCard } from "@/components/project/scurve/project-scurve-card";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { BudgetView } from "@/components/qs/budget-view";
import { BudgetRevisions } from "@/components/qs/budget-revisions";
import { CostEntry } from "@/components/qs/cost-entry";
import { CostPerM2Dashboard } from "@/components/qs/cost-per-m2-dashboard";
import { CostSummaryCards, MetricTile, dsNumber, dsSigned } from "@/components/qs/cost-summary-cards";
import {
  getBudgetSummary, getProgressClaims, getVariationOrders, summariseCommercialTotals,
  type BudgetSummary, type QsProgressClaim, type QsVariationOrder,
} from "@/lib/qs/qs-service";
import { cn } from "@/lib/utils";
import { StatusPill, type DsStatus } from "@/components/ui/status-pill";

const SUB_TABS = [
  { id: "overview", label: "Cost Dashboard" },
  { id: "variance", label: "Budget & Variance" },
  { id: "revisions", label: "Budget Revisions" },
  { id: "costs", label: "Cost Transactions" },
  { id: "cost-per-m2", label: "Cost / m²" },
] as const;

type SubTab = (typeof SUB_TABS)[number]["id"];
interface Props { projectId: string; projectName?: string }

const money = (value: number) => new Intl.NumberFormat("en-US", {
  style: "currency", currency: "USD", minimumFractionDigits: 0, maximumFractionDigits: 0,
}).format(value);

const shortDate = (value: string | null) => value
  ? new Date(value).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
  : "Not set";

// VO / claim workflow states onto the system's six fixed states; the word shown is the record's own.
function statusOf(status: string): DsStatus {
  if (["certified", "paid", "implemented"].includes(status)) return "complete";
  if (status === "approved") return "ontrack";
  if (["submitted", "client_reviewed"].includes(status)) return "atrisk";
  if (status === "rejected") return "blocked";
  return "draft";
}
const statusLabel = (status: string) => {
  const s = status.replace(/_/g, " ");
  return s.charAt(0).toUpperCase() + s.slice(1);
};

/** Kept for existing callers (Cost / m²); renders the DCOS Design System MetricTile. */
export function MetricCard({ label, value, detail, icon: Icon, tone = "slate" }: {
  label: string; value: string; detail: string; icon: typeof TrendingUp; tone?: "slate" | "blue" | "emerald";
}) {
  return (
    <MetricTile
      label={label}
      value={value}
      caption={detail}
      icon={<Icon aria-hidden />}
      marker={tone === "emerald" ? "ontrack" : tone === "blue" ? "complete" : undefined}
    />
  );
}

/** Section card: hairline, 4px radius, optional 3px status marker, Archivo title, mono-eyebrow aside. */
function Panel({ title, aside, marker, children }: { title: string; aside?: React.ReactNode; marker?: "atrisk" | "complete"; children: React.ReactNode }) {
  return (
    <section className={cn(
      "rounded-lg border border-border bg-card p-4 shadow-ds-1",
      marker === "atrisk" && "border-t-[3px] border-t-status-atrisk-dot",
      marker === "complete" && "border-t-[3px] border-t-status-complete-dot",
    )}>
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h3 className="font-display text-base font-semibold tracking-[-0.02em] text-foreground">{title}</h3>
        {aside && <span className="text-xs text-muted-foreground">{aside}</span>}
      </div>
      {children}
    </section>
  );
}

const mono = "font-mono tabular-nums";

export function CostDashboard({ projectId, projectName }: Props) {
  const [summary, setSummary] = useState<BudgetSummary | null>(null);
  const [variations, setVariations] = useState<QsVariationOrder[]>([]);
  const [claims, setClaims] = useState<QsProgressClaim[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [budget, vos, progressClaims] = await Promise.all([
        getBudgetSummary(projectId), getVariationOrders(projectId), getProgressClaims(projectId),
      ]);
      setSummary(budget); setVariations(vos); setClaims(progressClaims);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to load cost control data");
    } finally { setLoading(false); }
  }, [projectId]);

  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  const utilization = useMemo(() => (summary?.sections ?? []).slice(0, 5).map((section) => ({
    name: section.title, budget: section.budget, committed: section.committed,
    percentage: section.budget > 0 ? Math.round((section.committed / section.budget) * 100) : 0,
  })), [summary]);
  const totals = useMemo(() => summariseCommercialTotals(variations, claims), [variations, claims]);
  const contractSum = claims[0] ? Number(claims[0].original_contract_sum) : summary?.totalBudget ?? 0;
  const projectedMargin = contractSum - (summary?.totalForecast ?? 0);

  if (loading) return <div className="flex justify-center py-24"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;
  if (!summary) return null;

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-3">
        <div>
          <div className="mb-1 flex items-center gap-2">
            <StatusPill status="live" size="sm" />
            <span className="ds-eyebrow">Project cost control</span>
          </div>
          <h2 className="font-display text-[19px] font-semibold leading-[1.24] tracking-[-0.02em] text-foreground">{projectName || "Selected project"}</h2>
          <p className="mt-0.5 text-[13px] text-muted-foreground">Cost, certification and budget exposure from the project record</p>
        </div>
        <Button variant="outline" size="sm" onClick={load}><RefreshCw className="h-3.5 w-3.5" />Refresh</Button>
      </header>

      <CostSummaryCards summary={summary} />

      <div className="grid gap-3 sm:grid-cols-3">
        <MetricTile
          label="Contract sum"
          value={dsNumber(contractSum)}
          unit="USD"
          caption={claims[0] ? "From the latest progress claim" : "No claims yet · budget shown"}
        />
        <MetricTile
          label="Certified claims"
          value={dsNumber(totals.certifiedClaimValue)}
          unit="USD"
          caption={<><span className="font-mono tabular-nums">{totals.certifiedClaimCount}</span> certified or paid</>}
        />
        <MetricTile
          label="Projected margin"
          value={contractSum > 0 ? ((projectedMargin / contractSum) * 100).toFixed(1) : "0.0"}
          unit="%"
          delta={`${dsSigned(projectedMargin)} USD`}
          deltaTone={projectedMargin < 0 ? "down" : projectedMargin > 0 ? "up" : "neutral"}
          marker={projectedMargin < 0 ? "blocked" : undefined}
          caption="Contract sum less forecast at completion"
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-[2fr_1fr]">
        {/* The real project S-curve (doc 33): cost-loaded baseline vs earned, actual and certified. */}
        <ProjectScurveCard projectId={projectId} compact />
        <Panel title="Budget utilisation by WBS section" aside="Committed against budget">
          {utilization.length === 0 ? <p className="py-12 text-center text-[13px] text-muted-foreground">No BOQ sections yet · add sections to see utilisation</p> : <div className="space-y-4">
            {utilization.map((item) => <div key={item.name}>
              <div className="mb-1 flex justify-between gap-3 text-[13px]"><span className="truncate font-medium text-foreground">{item.name}</span><span className={cn(mono, "text-xs", item.percentage > 100 ? "text-status-blocked-fg" : "text-muted-foreground")}>{item.percentage}%</span></div>
              <div className="h-1.5 overflow-hidden rounded-[1px] bg-surface-sunken"><div className={cn("h-full transition-[width] duration-200", item.percentage > 100 ? "bg-status-blocked-dot" : item.percentage > 85 ? "bg-status-atrisk-dot" : "bg-graphite-60")} style={{ width: `${Math.min(item.percentage, 100)}%` }} /></div>
              <div className={cn(mono, "mt-1 flex justify-between text-[11px] text-muted-foreground")}><span>Committed {money(item.committed)}</span><span>Budget {money(item.budget)}</span></div>
            </div>)}
          </div>}
        </Panel>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title="Variation orders" marker="atrisk" aside={<>Approved <span className={cn(mono, "text-foreground")}>{money(totals.approvedVoValue)}</span></>}>
          {variations.length === 0 ? <p className="py-8 text-center text-[13px] text-muted-foreground">No variation orders raised</p> : <div className="divide-y divide-border">{variations.slice(0, 3).map((item) => <div key={item.id} className="flex gap-3 py-2.5"><div className="min-w-0 flex-1"><div className="flex items-center gap-2"><span className={cn(mono, "text-xs font-medium text-foreground")}>{item.vo_number}</span><StatusPill size="sm" status={statusOf(item.status)} label={statusLabel(item.status)} /></div><p className="mt-1 truncate text-[13px] text-card-foreground">{item.title}</p><p className="mt-0.5 text-xs text-muted-foreground">Schedule impact <span className={mono}>{item.schedule_impact_days} days</span></p></div><p className={cn(mono, "pt-1 text-[13px] font-medium text-foreground")}>{money(Number(item.total_amount))}</p></div>)}</div>}
          <Link href="/dashboard/qs/variations" className="mt-3 block text-right text-xs font-medium text-link hover:text-link-hover hover:underline">View variation register →</Link>
        </Panel>
        <Panel title="Progress claims" marker="complete" aside={<><span className={cn(mono, "text-foreground")}>{claims.length}</span> claims</>}>
          {claims.length === 0 ? <p className="py-8 text-center text-[13px] text-muted-foreground">No progress claims created</p> : <div className="divide-y divide-border">{claims.slice(0, 3).map((item) => <div key={item.id} className="flex gap-3 py-2.5"><div className="min-w-0 flex-1"><div className="flex items-center gap-2"><span className={cn(mono, "text-xs font-medium text-foreground")}>Claim {item.claim_number}</span><StatusPill size="sm" status={statusOf(item.status)} label={statusLabel(item.status)} /></div><p className="mt-1 text-xs text-muted-foreground">Period end <span className={mono}>{shortDate(item.period_end)}</span> · retention <span className={mono}>{money(Number(item.retention_amount))}</span></p></div><p className={cn(mono, "pt-1 text-[13px] font-medium text-foreground")}>{money(Number(item.certified_amount ?? item.current_payment_due))}</p></div>)}</div>}
          <Link href="/dashboard/qs/claims" className="mt-3 block text-right text-xs font-medium text-link hover:text-link-hover hover:underline">View progress claims →</Link>
        </Panel>
      </div>
    </div>
  );
}

export function CostControl({ projectId, projectName }: Props) {
  const searchParams = useSearchParams();
  const subParam = searchParams.get("sub") as SubTab | null;
  const subTab: SubTab = subParam && SUB_TABS.some((t) => t.id === subParam) ? subParam : "overview";

  return (
    <div className="space-y-4">
      {subTab === "overview" && <CostDashboard projectId={projectId} projectName={projectName} />}
      {subTab === "variance" && <BudgetView projectId={projectId} projectName={projectName} />}
      {subTab === "revisions" && <BudgetRevisions projectId={projectId} />}
      {subTab === "costs" && <CostEntry projectId={projectId} />}
      {subTab === "cost-per-m2" && <CostPerM2Dashboard projectId={projectId} projectName={projectName} />}
    </div>
  );
}
