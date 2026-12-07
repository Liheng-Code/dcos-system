"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CircleDollarSign, Loader2, ReceiptText, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { WbsEvmPanel } from "@/components/project/wbs/wbs-evm-panel";
import { type WbsTaskRecord } from "@/components/project/wbs/wbs-types";
import { currency, getWbsNodeCostBreakdown, toNumber } from "@/lib/evm-service";
import { getWbsCommercialSummary, getWbsBudgetRollup, type CommercialSummary } from "@/lib/qs/public";
import { cn } from "@/lib/utils";

interface Props {
  projectId: string;
  wbsNodeId: string;
  tasks: WbsTaskRecord[];
  nodeBudget?: number | null;
  nodeActual?: number | null;
}

interface BoqItem {
  id: string;
  description: string;
  unit: string | null;
  quantity: number | string | null;
  unit_rate: number | string | null;
  total_amount: number | string | null;
  qs_boq_sections?: { title: string } | { title: string }[] | null;
}

interface Transaction {
  id: string;
  boq_item_id: string | null;
  transaction_type: string;
  cost_category: string;
  description: string;
  total_cost: number | string | null;
  cost_date: string | null;
  vendor_name: string | null;
  payment_status: string;
}

function fmtDate(iso: string | null) {
  return iso ? new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "-";
}

function sectionTitle(item: BoqItem): string {
  const section = item.qs_boq_sections;
  if (Array.isArray(section)) return section[0]?.title ?? "Unsectioned";
  return section?.title ?? "Unsectioned";
}

export function WbsCostTab({ projectId, wbsNodeId, tasks, nodeBudget, nodeActual }: Props) {
  const [boqItems, setBoqItems] = useState<BoqItem[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [commercialSummary, setCommercialSummary] = useState<CommercialSummary | null>(null);
  const [rollup, setRollup] = useState<{ rollupBudget: number; rollupActual: number; nodeCount: number } | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [data, summary, roll] = await Promise.all([
        getWbsNodeCostBreakdown(projectId, wbsNodeId),
        getWbsCommercialSummary(projectId, wbsNodeId),
        getWbsBudgetRollup(projectId, wbsNodeId),
      ]);
      setBoqItems(data.boqItems as unknown as BoqItem[]);
      setTransactions(data.transactions as Transaction[]);
      setCommercialSummary(summary);
      setRollup(roll);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to load WBS cost data");
    } finally {
      setLoading(false);
    }
  }, [projectId, wbsNodeId]);

  useEffect(() => {
    void Promise.resolve().then(() => load());
  }, [load]);

  const totals = useMemo(() => {
    const boqBudget = boqItems.reduce((sum, item) => sum + toNumber(item.total_amount), 0);
    const taskBudget = tasks.reduce((sum, task) => sum + toNumber(task.budget_cost), 0);
    const txActual = transactions.reduce((sum, tx) => sum + toNumber(tx.total_cost), 0);
    const taskActual = tasks.reduce((sum, task) => sum + toNumber(task.actual_cost), 0);
    const budget = commercialSummary?.budget || boqBudget || taskBudget || toNumber(nodeBudget);
    const actual = commercialSummary?.actual || txActual || taskActual || toNumber(nodeActual);
    const committed = commercialSummary?.committed ?? 0;
    const forecast = commercialSummary?.forecast || Math.max(budget, actual, committed);
    return {
      budget,
      committed,
      actual,
      forecast,
      variance: budget - forecast,
      spentPct: budget > 0 ? (actual / budget) * 100 : 0,
    };
  }, [boqItems, commercialSummary, nodeActual, nodeBudget, tasks, transactions]);

  if (loading) {
    return <div className="flex justify-center py-12"><Loader2 className="h-5 w-5 animate-spin text-text-faint" /></div>;
  }

  return (
    <div className="space-y-4">
      <section className="rounded-xl border border-line-hairline p-4">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <CircleDollarSign className="h-4 w-4" />
            WBS cost summary
          </div>
          <Button variant="outline" size="sm" onClick={load}>
            <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
            Refresh
          </Button>
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
          <div className="rounded-lg bg-surface-page p-3">
            <div className="text-lg font-semibold text-text-strong">{currency(totals.budget)}</div>
            <div className="mt-1 text-[10px] font-mono uppercase tracking-[0.09em]r text-text-faint">Budget</div>
          </div>
          <div className="rounded-lg bg-surface-page p-3">
            <div className="text-lg font-semibold text-text-strong">{currency(totals.committed)}</div>
            <div className="mt-1 text-[10px] font-mono uppercase tracking-[0.09em]r text-text-faint">Committed</div>
          </div>
          <div className="rounded-lg bg-surface-page p-3">
            <div className="text-lg font-semibold text-text-strong">{currency(totals.actual)}</div>
            <div className="mt-1 text-[10px] font-mono uppercase tracking-[0.09em]r text-text-faint">Actual</div>
          </div>
          <div className="rounded-lg bg-surface-page p-3">
            <div className="text-lg font-semibold text-text-strong">{currency(totals.forecast)}</div>
            <div className="mt-1 text-[10px] font-mono uppercase tracking-[0.09em]r text-text-faint">Forecast</div>
          </div>
          <div className="rounded-lg bg-surface-page p-3">
            <div className={cn("text-lg font-semibold", totals.variance >= 0 ? "text-status-ontrack-fg" : "text-status-blocked-fg")}>{currency(totals.variance)}</div>
            <div className="mt-1 text-[10px] font-mono uppercase tracking-[0.09em]r text-text-faint">Variance</div>
          </div>
          <div className="rounded-lg bg-surface-page p-3">
            <div className="text-lg font-semibold text-text-strong">{totals.spentPct.toFixed(1)}%</div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-line-hairline">
              <div className={cn("h-full", totals.spentPct > 100 ? "bg-status-blocked-dot" : "bg-status-ontrack-dot")} style={{ width: `${Math.min(totals.spentPct, 100)}%` }} />
            </div>
          </div>
        </div>
      </section>

      {/* Rollup (incl. children) */}
      {rollup && rollup.nodeCount > 1 && (
        <section className="rounded-xl border border-status-complete-line bg-surface-info-soft/40 p-4">
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-tone-info-fg">
            <CircleDollarSign className="h-4 w-4" />
            Budget Rollup (incl. {rollup.nodeCount} nodes)
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-lg bg-surface-card p-3 shadow-ds-1">
              <div className="text-lg font-semibold text-tone-info-fg">{currency(rollup.rollupBudget)}</div>
              <div className="mt-1 text-[10px] font-mono uppercase tracking-[0.09em]r text-text-link">Total budget</div>
            </div>
            <div className="rounded-lg bg-surface-card p-3 shadow-ds-1">
              <div className="text-lg font-semibold text-tone-info-fg">{currency(rollup.rollupActual)}</div>
              <div className="mt-1 text-[10px] font-mono uppercase tracking-[0.09em]r text-text-link">Total actual</div>
            </div>
            <div className="rounded-lg bg-surface-card p-3 shadow-ds-1">
              <div className={cn("text-lg font-semibold", rollup.rollupBudget - rollup.rollupActual >= 0 ? "text-status-ontrack-fg" : "text-status-blocked-fg")}>
                {currency(rollup.rollupBudget - rollup.rollupActual)}
              </div>
              <div className="mt-1 text-[10px] font-mono uppercase tracking-[0.09em]r text-text-link">Variance</div>
            </div>
          </div>
        </section>
      )}

      <section className="rounded-xl border border-line-hairline p-4">
        <div className="mb-4 flex items-center gap-2 text-sm font-semibold">
          <ReceiptText className="h-4 w-4" />
          BOQ allocations
        </div>
        {boqItems.length === 0 ? (
          <div className="rounded-lg border border-dashed border-line-hairline py-8 text-center text-xs text-text-faint">
            No BOQ items are allocated to this WBS node.
          </div>
        ) : (
          <div className="overflow-hidden rounded-lg border border-line-hairline">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b bg-surface-page text-[10px] font-mono uppercase tracking-[0.09em]r text-text-muted">
                  <th className="px-3 py-2 text-left">Item</th>
                  <th className="px-3 py-2 text-right">Qty</th>
                  <th className="px-3 py-2 text-right">Rate</th>
                  <th className="px-3 py-2 text-right">Budget</th>
                </tr>
              </thead>
              <tbody>
                {boqItems.map((item) => (
                  <tr key={item.id} className="border-b border-line-hairline last:border-0">
                    <td className="px-3 py-2">
                      <div className="font-medium text-text-strong">{item.description}</div>
                      <div className="mt-0.5 text-[10px] text-text-faint">{sectionTitle(item)} · {item.unit ?? "-"}</div>
                    </td>
                    <td className="px-3 py-2 text-right">{toNumber(item.quantity).toLocaleString()}</td>
                    <td className="px-3 py-2 text-right">{currency(toNumber(item.unit_rate))}</td>
                    <td className="px-3 py-2 text-right font-semibold">{currency(toNumber(item.total_amount))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="rounded-xl border border-line-hairline p-4">
        <div className="mb-4 flex items-center gap-2 text-sm font-semibold">
          <ReceiptText className="h-4 w-4" />
          Actual cost transactions
        </div>
        {transactions.length === 0 ? (
          <div className="rounded-lg border border-dashed border-line-hairline py-8 text-center text-xs text-text-faint">
            No actual cost transactions are posted to this WBS node yet.
          </div>
        ) : (
          <div className="overflow-hidden rounded-lg border border-line-hairline">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b bg-surface-page text-[10px] font-mono uppercase tracking-[0.09em]r text-text-muted">
                  <th className="px-3 py-2 text-left">Date</th>
                  <th className="px-3 py-2 text-left">Description</th>
                  <th className="px-3 py-2 text-center">Category</th>
                  <th className="px-3 py-2 text-right">Cost</th>
                </tr>
              </thead>
              <tbody>
                {transactions.map((tx) => (
                  <tr key={tx.id} className="border-b border-line-hairline last:border-0">
                    <td className="px-3 py-2 text-text-muted">{fmtDate(tx.cost_date)}</td>
                    <td className="px-3 py-2">
                      <div className="font-medium text-text-strong">{tx.description}</div>
                      <div className="mt-0.5 text-[10px] text-text-faint">{tx.vendor_name ?? tx.transaction_type} · {tx.payment_status}</div>
                    </td>
                    <td className="px-3 py-2 text-center capitalize text-text-muted">{tx.cost_category}</td>
                    <td className="px-3 py-2 text-right font-semibold">{currency(toNumber(tx.total_cost))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="rounded-xl border border-line-hairline p-4">
        <div className="mb-4 flex items-center gap-2 text-sm font-semibold">
          <CircleDollarSign className="h-4 w-4" />
          Earned value management
        </div>
        <WbsEvmPanel tasks={tasks} />
      </section>
    </div>
  );
}
