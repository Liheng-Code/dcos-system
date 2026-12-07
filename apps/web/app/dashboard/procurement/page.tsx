"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Loader2, FileText, Package, Building2, CheckSquare, TrendingUp, ShieldCheck, ShoppingCart } from "lucide-react";
import { KPICard } from "@/components/ui/kpi-card";
import {
  ModuleHome, KpiRow, AttentionList, ActivityList, QuickLinks,
  type AttentionItem, type ActivityEntry,
} from "@/components/dashboard/module-home";
import {
  countApprovedSuppliersExpiringBy, countDeliveriesInTransit, countPosInApproval, countPrsAwaitingApproval,
  countSuppliers, listRecentlyUpdatedPos, listRecentlyUpdatedPrs,
} from "@/lib/procurement/procurement-queries";

interface Stats { pendingPR: number; pendingPO: number; supplierCount: number; inTransit: number; pqExpiring: number }

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const statusLabel = (s: string | null) => (s ?? "").replace(/_/g, " ");

const QUICK_LINKS = [
  { label: "New purchase requisition", href: "/dashboard/procurement/pr/new", icon: FileText },
  { label: "New purchase order", href: "/dashboard/procurement/po/new", icon: Package },
  { label: "Record goods receipt", href: "/dashboard/procurement/goods-receipt/new", icon: CheckSquare },
  { label: "Suppliers", href: "/dashboard/procurement/suppliers", icon: Building2 },
  { label: "Supplier prequalification", href: "/dashboard/procurement/prequalification", icon: ShieldCheck },
];

export default function ProcurementDashboardPage() {
  const router = useRouter();
  const [checking, setChecking] = useState(true);
  const [stats, setStats] = useState<Stats | null>(null);
  const [activity, setActivity] = useState<ActivityEntry[] | null>(null);

  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getSession().then(({ data }) => {
      if (!data.session) { router.push("/"); return; }
      setChecking(false);

      const in30Days = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
      Promise.all([
        countPrsAwaitingApproval(),
        countPosInApproval(),
        countSuppliers(),
        countApprovedSuppliersExpiringBy(in30Days),
        countDeliveriesInTransit(),
      ]).then(([pr, po, sup, pq, tr]) => setStats({
        pendingPR: pr.count ?? 0,
        pendingPO: po.count ?? 0,
        supplierCount: sup.count ?? 0,
        pqExpiring: pq.count ?? 0,
        inTransit: tr.count ?? 0,
      }));

      Promise.all([listRecentlyUpdatedPrs(5), listRecentlyUpdatedPos(5)]).then(([prs, pos]) => {
        setActivity([
          ...(prs.data ?? []).map((r) => ({
            id: `pr-${r.id}`, when: r.updated_at, text: r.pr_number ?? "Purchase requisition",
            detail: statusLabel(r.approval_status), href: `/dashboard/procurement/pr/${r.id}`,
          })),
          ...(pos.data ?? []).map((r) => ({
            id: `po-${r.id}`, when: r.updated_at, text: r.po_number ?? "Purchase order",
            detail: statusLabel(r.status), href: `/dashboard/procurement/po/${r.id}`,
          })),
        ]);
      });
    });
  }, [router]);

  if (checking) return <div className="flex h-full items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>;

  const attention: AttentionItem[] = [];
  if (stats) {
    if (stats.pendingPR > 0) attention.push({ label: `${plural(stats.pendingPR, "requisition", "requisitions")} awaiting approval`, count: stats.pendingPR, tone: "atrisk", href: "/dashboard/procurement/pr", hint: "Submitted or under budget review" });
    if (stats.pendingPO > 0) attention.push({ label: `${plural(stats.pendingPO, "purchase order", "purchase orders")} in approval`, count: stats.pendingPO, tone: "atrisk", href: "/dashboard/procurement/po", hint: "Submitted or approved, not yet issued" });
    if (stats.pqExpiring > 0) attention.push({ label: `${plural(stats.pqExpiring, "supplier prequalification", "supplier prequalifications")} expiring`, count: stats.pqExpiring, tone: "atrisk", href: "/dashboard/procurement/prequalification", hint: "Within the next 30 days" });
    if (stats.inTransit > 0) attention.push({ label: `${plural(stats.inTransit, "delivery", "deliveries")} in transit`, count: stats.inTransit, tone: "live", href: "/dashboard/procurement/goods-receipt", hint: "Record goods receipt on arrival" });
  }

  return (
    <ModuleHome
      title="Procurement"
      description="Requisitions, purchase orders, suppliers and deliveries"
      icon={ShoppingCart}
      kpis={
        <KpiRow loading={!stats} placeholders={5}>
          {stats && (
            <>
              <KPICard label="Pending PRs" value={stats.pendingPR} icon={FileText} href="/dashboard/procurement/pr" subtitle="Awaiting approval" />
              <KPICard label="POs in approval" value={stats.pendingPO} icon={Package} href="/dashboard/procurement/po" subtitle="Not yet issued" />
              <KPICard label="Suppliers" value={stats.supplierCount} icon={Building2} href="/dashboard/procurement/suppliers" subtitle="In the register" />
              <KPICard label="PQ expiring" value={stats.pqExpiring} icon={ShieldCheck} href="/dashboard/procurement/prequalification" subtitle="Next 30 days" />
              <KPICard label="In transit" value={stats.inTransit} icon={TrendingUp} href="/dashboard/procurement/goods-receipt" subtitle="Deliveries on the way" />
            </>
          )}
        </KpiRow>
      }
      attention={<AttentionList items={attention} loading={!stats} />}
      activity={<ActivityList entries={activity ?? []} loading={!activity} />}
      quickLinks={<QuickLinks links={QUICK_LINKS} />}
    />
  );
}
