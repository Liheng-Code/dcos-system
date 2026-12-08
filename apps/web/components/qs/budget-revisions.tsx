"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Clock, GitCompare, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  type QsBudgetRevision,
  approveBudgetRevision,
  getBudgetRevisions,
} from "@/lib/qs/qs-service";
import { useQsPermissions } from "@/hooks/use-qs-permissions";

const fmt = (n: number | null | undefined) =>
  n == null ? "—" : n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

interface Props { projectId: string }

export function BudgetRevisions({ projectId }: Props) {
  const { can } = useQsPermissions();

  const [revisions, setRevisions] = useState<QsBudgetRevision[]>([]);
  const [loading, setLoading]     = useState(true);
  const [filter, setFilter]       = useState<"all" | "pending" | "approved">("all");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getBudgetRevisions(projectId);
      setRevisions(data);
    } catch (e: any) { toast.error(e.message); }
    finally { setLoading(false); }
  }, [projectId]);

  useEffect(() => { void load(); }, [load]);

  async function handleApprove(id: string) {
    try {
      await approveBudgetRevision(id);
      await load();
      toast.success("Budget revision approved");
    } catch (e: any) { toast.error(e.message); }
  }

  if (loading) {
    return <div className="flex justify-center py-20"><Loader2 className="h-6 w-6 animate-spin text-text-faint" /></div>;
  }

  const pending  = revisions.filter((r) => !r.approved_at);
  const approved = revisions.filter((r) =>  r.approved_at);
  const filtered =
    filter === "pending"  ? pending  :
    filter === "approved" ? approved :
    revisions;

  return (
    <div className="space-y-4">
      {/* Header + KPIs */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-line-hairline bg-surface-card p-4 shadow-ds-1">
          <p className="font-mono text-[10px] uppercase tracking-[0.09em] text-text-faint">Total revisions</p>
          <p className="mt-1 text-2xl font-semibold text-text-body">{revisions.length}</p>
          <p className="mt-1 text-xs text-text-faint">All BOQ item revisions</p>
        </div>
        <div className="rounded-xl border border-status-atrisk-bg bg-status-atrisk-bg p-4 shadow-ds-1">
          <p className="font-mono text-[10px] uppercase tracking-[0.09em] text-status-atrisk-fg">Pending approval</p>
          <p className="mt-1 text-2xl font-semibold text-status-atrisk-fg">{pending.length}</p>
          <p className="mt-1 text-xs text-status-atrisk-dot">Awaiting QS Manager sign-off</p>
        </div>
        <div className="rounded-xl border border-status-ontrack-bg bg-status-ontrack-bg p-4 shadow-ds-1">
          <p className="font-mono text-[10px] uppercase tracking-[0.09em] text-status-ontrack-fg">Approved</p>
          <p className="mt-1 text-2xl font-semibold text-status-ontrack-fg">{approved.length}</p>
          <p className="mt-1 text-xs text-status-ontrack-dot">Effective budget amendments</p>
        </div>
      </div>

      {/* Filter chips */}
      <div className="flex gap-2">
        {(["all", "pending", "approved"] as const).map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={cn(
              "rounded-full px-3 py-1 text-xs font-medium capitalize transition-colors",
              filter === f
                ? "bg-surface-inverse-2 text-white"
                : "bg-surface-sunken text-text-muted hover:bg-line-hairline",
            )}
          >
            {f}
          </button>
        ))}
      </div>

      {/* Table */}
      {filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-line-hairline py-20 text-center">
          <GitCompare className="mb-3 h-9 w-9 text-text-faint" />
          <p className="text-sm font-medium text-text-muted">
            {filter === "pending" ? "No pending budget revisions" : "No revisions found"}
          </p>
          <p className="mt-1 text-xs text-text-faint">
            Budget revisions are created when a locked BOQ item is amended.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-line-hairline shadow-ds-1">
          <table className="w-full text-xs">
            <thead>
              <tr className="font-mono bg-surface-page text-[10px] uppercase tracking-[0.09em] text-text-faint">
                <th className="px-3 py-2 text-left">BOQ item</th>
                <th className="px-3 py-2 text-center">Prev qty</th>
                <th className="px-3 py-2 text-center">New qty</th>
                <th className="px-3 py-2 text-right">Prev total</th>
                <th className="px-3 py-2 text-right">New total</th>
                <th className="px-3 py-2 text-right">Impact</th>
                <th className="px-3 py-2 text-left">Reason</th>
                <th className="px-3 py-2 text-left">Revised</th>
                <th className="px-3 py-2 text-center">Status</th>
                <th className="w-20 px-3 py-2"></th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((rev) => {
                const impact = (Number(rev.new_total ?? 0)) - (Number(rev.prev_total ?? 0));
                return (
                  <tr key={rev.id} className="border-t border-line-hairline hover:bg-surface-hover/60">
                    <td className="max-w-[180px] truncate px-3 py-2 font-medium text-text-body">
                      {(rev.qs_boq_items as any)?.description ?? "—"}
                      <span className="ml-1 text-[10px] text-text-faint">
                        {(rev.qs_boq_items as any)?.unit}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-center text-text-muted">{fmt(Number(rev.prev_quantity))}</td>
                    <td className="px-3 py-2 text-center font-medium text-text-body">{fmt(Number(rev.new_quantity))}</td>
                    <td className="px-3 py-2 text-right text-text-muted">${fmt(Number(rev.prev_total))}</td>
                    <td className="px-3 py-2 text-right font-semibold text-text-body">${fmt(Number(rev.new_total))}</td>
                    <td className={cn(
                      "px-3 py-2 text-right font-semibold",
                      impact >= 0 ? "text-status-ontrack-fg" : "text-status-blocked-fg",
                    )}>
                      {impact >= 0 ? "+" : ""}${fmt(impact)}
                    </td>
                    <td className="max-w-[180px] truncate px-3 py-2 text-text-muted">{rev.reason ?? "—"}</td>
                    <td className="px-3 py-2 text-text-faint">{rev.revised_at.slice(0, 10)}</td>
                    <td className="px-3 py-2 text-center">
                      {rev.approved_at ? (
                        <span className="inline-flex items-center gap-1 rounded-sm bg-status-ontrack-bg px-2 py-0.5 text-[10px] font-medium text-status-ontrack-fg">
                          <CheckCircle2 className="h-3 w-3" /> Approved
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-sm bg-status-atrisk-bg px-2 py-0.5 text-[10px] font-medium text-status-atrisk-fg">
                          <Clock className="h-3 w-3" /> Pending
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right">
                      {!rev.approved_at && can("boq", "approve") && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-[10px]"
                          onClick={() => void handleApprove(rev.id)}
                        >
                          Approve
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
