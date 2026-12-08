"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import {
  BookOpen, DollarSign, Loader2, BarChart2, Shield,
  Briefcase, History, Activity, ArrowRight, Ruler,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { KPICard } from "@/components/ui/kpi-card";
import { useProject } from "@/components/dashboard/project-context";
import { ContingencyRegister } from "@/components/qs/contingency-register";
import { CurrencySettings } from "@/components/qs/currency-settings";
import { QsAuditLog } from "@/components/qs/audit-log";
import { CostControl } from "@/components/qs/cost-control";
import { PortfolioView } from "@/components/qs/portfolio-view";
import {
  getBoqList,
  getVariationOrders,
  getContingencyBalance,
  getProgressClaims,
  getBudgetSummary,
  getQsAuditLog,
  summariseCommercialTotals,
  type BudgetSummary,
  type QsAuditEntry,
} from "@/lib/qs/qs-service";
import { CostSummaryCards } from "@/components/qs/cost-summary-cards";
import { toast } from "sonner";
import {
  ModuleHome, ModuleHomeHeader, KpiRow, AttentionList, ActivityList, QuickLinks,
  type AttentionItem, type ActivityEntry, type QuickLink,
} from "@/components/dashboard/module-home";

const TABS = [
  { id: "cost-control", label: "Cost Control"       },
  { id: "contingency",  label: "Contingency"         },
  { id: "portfolio",    label: "Portfolio"           },
  { id: "audit",        label: "Audit Log"           },
  { id: "currency",     label: "Currency"            },
] as const;

type Tab = (typeof TABS)[number]["id"];

const QUICK_ACCESS = [
  { id: "boq",         label: "Bill of quantities", icon: BookOpen,       desc: "Manage project BOQs, items, and pricing", href: "/dashboard/qs/boq" },
  { id: "cost-control", label: "Cost control",       icon: BarChart2,      desc: "Budget vs actual, revisions, transactions" },
  { id: "contingency",  label: "Contingency",         icon: Shield,         desc: "Contingency reserve and drawdowns" },
  { id: "portfolio",    label: "Portfolio",           icon: Briefcase,      desc: "Cross-project cost analytics and EVM" },
  { id: "audit",        label: "Audit log",           icon: History,        desc: "Track changes across all QS records" },
  { id: "currency",     label: "Currency",            icon: DollarSign,     desc: "Multi-currency and exchange rates" },
  { id: "qto",          label: "Quantity take-off",   icon: Ruler,          desc: "Measure drawings and build net quantities", href: "/dashboard/qto" },
] as const;

interface QsDashboardData {
  boqCount: number;
  totalBoqValue: number;
  voCount: number;
  approvedVoCount: number;
  approvedVoValue: number;
  contingencyBudget: number;
  contingencyApproved: number;
  contingencyPending: number;
  contingencyBalance: number;
  claimCount: number;
  pendingClaimCount: number;
  totalClaimValue: number;
  budget: BudgetSummary;
  recentActivity: QsAuditEntry[];
}

function formatCurrencyShort(value: number): string {
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `$${(value / 1_000).toFixed(0)}K`;
  return `$${Math.round(value)}`;
}

function getTableLabel(table: string): string {
  const labels: Record<string, string> = {
    qs_variation_orders: "Variation",
    qs_progress_claims: "Claim",
    qs_retention_ledger: "Retention",
    qs_contingency_drawdowns: "Contingency",
    qs_budget_revisions: "Budget Revision",
    qs_boq: "BOQ",
    qs_boq_sections: "BOQ Section",
    qs_boq_items: "BOQ Item",
    qs_cost_transactions: "Cost Transaction",
    qs_vo_items: "VO Item",
    qs_claim_items: "Claim Item",
    qs_cost_baseline: "Cost Baseline",
  };
  return labels[table] ?? table.replace("qs_", "").replace(/_/g, " ");
}

function getActionLabel(action: string): string {
  const labels: Record<string, string> = {
    INSERT: "created",
    UPDATE: "updated",
    DELETE: "deleted",
  };
  return labels[action] ?? action.toLowerCase();
}

export default function QsPage() {
  return (
    <Suspense fallback={<div className="flex h-full items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>}>
      <QsContent />
    </Suspense>
  );
}

function QsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [checking, setChecking] = useState(true);
  const tabParam = searchParams.get("tab") as Tab | null;
  const activeTab = tabParam && TABS.some((t) => t.id === tabParam) ? tabParam : null;
  const [tab, setTab] = useState<Tab | null>(activeTab);
  const { selectedProjectId: projectId, selectedProject } = useProject();
  const projectName = selectedProject?.project_name ?? projectId;

  const [dashboardData, setDashboardData] = useState<QsDashboardData | null>(null);
  const [dataLoading, setDataLoading] = useState(true);

  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getSession().then(({ data }) => {
      if (!data.session) { router.push("/"); return; }
      setChecking(false);
    });
  }, [router]);

  useEffect(() => {
    if (!projectId) { setDashboardData(null); setDataLoading(false); return; }

    setDataLoading(true);
    Promise.all([
      getBoqList(projectId),
      getVariationOrders(projectId),
      getContingencyBalance(projectId),
      getProgressClaims(projectId),
      getBudgetSummary(projectId),
      getQsAuditLog(projectId, 5),
    ]).then(([boqsData, vos, contingency, claims, budget, audit]) => {
      const totalBoqValue = boqsData.reduce((s, b) => s + Number(b.total_amount), 0);
      const totals = summariseCommercialTotals(vos, claims);
      const pendingClaims = claims.filter((c) => c.status === "submitted" || c.status === "client_reviewed");

      setDashboardData({
        boqCount: boqsData.length,
        totalBoqValue,
        voCount: vos.length,
        approvedVoCount: totals.approvedVoCount,
        approvedVoValue: totals.approvedVoValue,
        contingencyBudget: contingency.contingencyBudget,
        contingencyApproved: contingency.approved,
        contingencyPending: contingency.pending,
        contingencyBalance: contingency.balance,
        claimCount: claims.length,
        pendingClaimCount: pendingClaims.length,
        totalClaimValue: totals.claimedValue,
        budget,
        recentActivity: audit,
      });
      setDataLoading(false);
    }).catch((error) => {
      toast.error(error instanceof Error ? error.message : "Failed to load QS data");
      setDataLoading(false);
    });
  }, [projectId]);

  useEffect(() => {
    setTab(activeTab);
  }, [activeTab]);

  if (checking) {
    return (
      <div className="flex h-full items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  const header = { title: "Quantity surveying", description: "Cost control, BOQ management, budget tracking and QS reporting", icon: DollarSign };

  if (tab && projectId) {
    return (
      <div className="flex h-full flex-col">
        <ModuleHomeHeader
          {...header}
          below={
            <Button variant="ghost" size="sm" className="gap-1.5 -ml-2 text-muted-foreground hover:text-foreground" onClick={() => { router.push("/dashboard/qs"); setTab(null); }}>
              <ArrowRight className="h-4 w-4 rotate-180" />
              Back to dashboard
            </Button>
          }
        />
        <div className="flex-1 overflow-y-auto p-6">
          {tab === "cost-control" && <CostControl         projectId={projectId} projectName={projectName} />}
          {tab === "contingency"  && <ContingencyRegister projectId={projectId} />}
          {tab === "portfolio"    && <PortfolioView />}
          {tab === "audit"        && <QsAuditLog          projectId={projectId} />}
          {tab === "currency"     && <CurrencySettings    projectId={projectId} />}
        </div>
      </div>
    );
  }

  const d = dashboardData;
  const loading = dataLoading || !d;

  const attention: AttentionItem[] = [];
  if (d) {
    if (d.budget.variance < 0) attention.push({ label: "Budget overrun", count: "!", tone: "blocked", href: "/dashboard/qs?tab=cost-control", hint: `${formatCurrencyShort(Math.abs(d.budget.variance))} overspent (${d.budget.variancePct.toFixed(1)}% over budget)` });
    if (d.pendingClaimCount > 0) attention.push({ label: "Pending claims", count: d.pendingClaimCount, tone: "atrisk", href: "/dashboard/qs/claims", hint: `${d.pendingClaimCount} claim${d.pendingClaimCount !== 1 ? "s" : ""} awaiting review or certification` });
    if (d.contingencyPending > 0) attention.push({ label: "Pending drawdowns", count: formatCurrencyShort(d.contingencyPending), tone: "atrisk", href: "/dashboard/qs?tab=contingency", hint: "Contingency drawdowns pending approval" });
  }

  const activity: ActivityEntry[] = (d?.recentActivity ?? []).map((entry) => ({
    id: entry.id,
    when: entry.changed_at,
    text: `${getTableLabel(entry.table_name)} ${getActionLabel(entry.action)}`,
  }));

  const quickLinks: QuickLink[] = QUICK_ACCESS.map((m) => {
    const href = "href" in m && m.href ? m.href : `/dashboard/qs?tab=${m.id}`;
    return {
      label: m.label,
      desc: m.desc,
      icon: m.icon,
      href,
      onClick: "href" in m && m.href ? undefined : () => setTab(m.id as Tab),
    };
  });

  return (
    <ModuleHome
      {...header}
      notice={!projectId ? "Select a project to view QS data." : undefined}
      kpis={
        <KpiRow loading={loading} placeholders={4}>
          {d && (
            <>
              <KPICard
                label="Total BOQ value"
                value={formatCurrencyShort(d.totalBoqValue)}
                icon={DollarSign}
                href="/dashboard/qs/boq"
                subtitle={`${d.boqCount} BOQ${d.boqCount !== 1 ? "s" : ""}`}
              />
              <KPICard
                label="Approved variations"
                value={d.approvedVoCount}
                icon={BarChart2}
                subtitle={d.approvedVoCount > 0 ? `Worth ${formatCurrencyShort(d.approvedVoValue)}` : "No approved variations"}
              />
              <KPICard
                label="Contingency used"
                value={d.contingencyBudget > 0 ? `${Math.round((d.contingencyApproved / d.contingencyBudget) * 100)}%` : "—"}
                icon={Shield}
                href="/dashboard/qs?tab=contingency"
                subtitle={`${formatCurrencyShort(d.contingencyBalance)} remaining`}
                trend={d.contingencyApproved > 0 ? ((d.contingencyApproved / d.contingencyBudget) > 0.75 ? "down" : "up") as "up" | "down" : undefined}
                trendLabel={d.contingencyApproved > 0 ? `${formatCurrencyShort(d.contingencyApproved)} drawn` : undefined}
              />
              <KPICard
                label="Active claims"
                value={d.pendingClaimCount}
                icon={Activity}
                href="/dashboard/qs/claims"
                subtitle={d.totalClaimValue > 0 ? `${formatCurrencyShort(d.totalClaimValue)} total claimed` : "No active claims"}
              />
            </>
          )}
        </KpiRow>
      }
      attention={<AttentionList items={attention} loading={loading} />}
      activity={<ActivityList entries={activity} loading={loading} />}
      quickLinks={<QuickLinks links={quickLinks} />}
    >
      {d && (d.budget.totalBudget > 0 || d.budget.totalActual > 0) && (
        <section aria-labelledby="qs-cost-position">
          <p id="qs-cost-position" className="ds-eyebrow mb-2">Cost position</p>
          <CostSummaryCards summary={d.budget} />
        </section>
      )}
    </ModuleHome>
  );
}
