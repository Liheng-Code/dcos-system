"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Plus, Shield, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  type QsBoqItem,
  type QsContingencyDrawdown,
  approveContingencyDrawdown,
  createContingencyDrawdown,
  getBoqItems,
  getContingencyBalance,
  getContingencyDrawdowns,
} from "@/lib/qs/qs-service";
import { useQsPermissions } from "@/hooks/use-qs-permissions";

const fmt = (n: number) =>
  n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const STATUS_CLS = {
  pending:  "bg-status-live-bg text-status-live-fg",
  approved: "bg-status-complete-bg text-status-complete-fg",
  rejected: "bg-status-blocked-bg text-status-blocked-fg",
} as const;

const BLANK = { amount: "", boq_item_id: "", reason: "" };

interface Props { projectId: string }

export function ContingencyRegister({ projectId }: Props) {
  const { can } = useQsPermissions();

  const [balance, setBalance]     = useState({ contingencyBudget: 0, approved: 0, pending: 0, balance: 0 });
  const [drawdowns, setDrawdowns] = useState<QsContingencyDrawdown[]>([]);
  const [boqItems, setBoqItems]   = useState<QsBoqItem[]>([]);
  const [loading, setLoading]     = useState(true);
  const [showForm, setShowForm]   = useState(false);
  const [form, setForm]           = useState(BLANK);
  const [saving, setSaving]       = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [bal, draws, items] = await Promise.all([
        getContingencyBalance(projectId),
        getContingencyDrawdowns(projectId),
        getBoqItems(projectId),
      ]);
      setBalance(bal);
      setDrawdowns(draws);
      setBoqItems(items.filter((i) => Number(i.contingency_pct) > 0));
    } catch (e: any) { toast.error(e.message); }
    finally { setLoading(false); }
  }, [projectId]);

  useEffect(() => { void load(); }, [load]);

  async function handleCreate() {
    const amount = parseFloat(form.amount);
    if (isNaN(amount) || amount <= 0) { toast.error("Amount is required."); return; }
    if (!form.reason.trim()) { toast.error("Reason is required."); return; }
    setSaving(true);
    try {
      await createContingencyDrawdown({
        project_id:  projectId,
        boq_item_id: form.boq_item_id || null,
        amount,
        reason:      form.reason.trim(),
      });
      setForm(BLANK);
      setShowForm(false);
      await load();
      toast.success("Drawdown request submitted");
    } catch (e: any) { toast.error(e.message); }
    finally { setSaving(false); }
  }

  async function handleDecision(id: string, status: "approved" | "rejected") {
    try {
      await approveContingencyDrawdown(id, status);
      await load();
      toast.success(`Drawdown ${status}`);
    } catch (e: any) { toast.error(e.message); }
  }

  if (loading) {
    return <div className="flex justify-center py-20"><Loader2 className="h-6 w-6 animate-spin text-text-faint" /></div>;
  }

  const usedPct = balance.contingencyBudget > 0
    ? Math.min((balance.approved / balance.contingencyBudget) * 100, 100)
    : 0;

  return (
    <div className="space-y-6">
      {/* KPI cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-line-hairline bg-surface-card p-4 shadow-ds-1">
          <p className="font-mono text-[10px] uppercase tracking-[0.09em] text-text-faint">Contingency budget</p>
          <p className="mt-1 text-2xl font-semibold text-text-body">${fmt(balance.contingencyBudget)}</p>
          <p className="mt-1 text-xs text-text-faint">Sum of item contingencies</p>
        </div>
        <div className="rounded-xl border border-status-ontrack-bg bg-status-ontrack-bg p-4 shadow-ds-1">
          <p className="font-mono text-[10px] uppercase tracking-[0.09em] text-status-ontrack-fg">Approved drawdowns</p>
          <p className="mt-1 text-2xl font-semibold text-status-ontrack-fg">${fmt(balance.approved)}</p>
          <p className="mt-1 text-xs text-status-ontrack-dot">{usedPct.toFixed(1)}% of budget used</p>
        </div>
        <div className="rounded-xl border border-status-atrisk-bg bg-status-atrisk-bg p-4 shadow-ds-1">
          <p className="font-mono text-[10px] uppercase tracking-[0.09em] text-status-atrisk-fg">Pending drawdowns</p>
          <p className="mt-1 text-2xl font-semibold text-status-atrisk-fg">${fmt(balance.pending)}</p>
          <p className="mt-1 text-xs text-status-atrisk-dot">Awaiting approval</p>
        </div>
        <div className="rounded-xl border border-status-blocked-bg bg-status-blocked-bg p-4 shadow-ds-1">
          <p className="font-mono text-[10px] uppercase tracking-[0.09em] text-status-blocked-dot">Remaining balance</p>
          <p className="mt-1 text-2xl font-semibold text-status-blocked-fg">${fmt(balance.balance)}</p>
          <p className="mt-1 text-xs text-status-blocked-dot">Available contingency</p>
        </div>
      </div>

      {/* Usage bar */}
      <div>
        <div className="mb-1 flex justify-between text-[10px] text-text-faint">
          <span>Contingency utilisation</span>
          <span>{usedPct.toFixed(1)}%</span>
        </div>
        <div className="h-2 w-full overflow-hidden rounded-[1px] bg-surface-sunken">
          <div
            className={cn("h-full rounded-full transition-all", usedPct > 80 ? "bg-status-blocked-dot" : "bg-status-ontrack-dot")}
            style={{ width: `${usedPct}%` }}
          />
        </div>
      </div>

      {/* Header + action */}
      <div className="flex items-center justify-between">
        <p className="text-sm text-text-muted">{drawdowns.length} drawdown request{drawdowns.length !== 1 ? "s" : ""}</p>
        {can("costs", "can_create") && (
          <Button size="sm" onClick={() => setShowForm(true)} className="gap-1.5">
            <Plus className="h-3.5 w-3.5" /> Request Drawdown
          </Button>
        )}
      </div>

      {/* Form */}
      {showForm && (
        <div className="fixed inset-0 z-50 flex">
          <div className="absolute inset-0 bg-black/40" onClick={() => setShowForm(false)} />
          <div className="relative ml-auto flex h-full w-full max-w-sm flex-col bg-surface-card shadow-ds-overlay">
            <div className="flex items-center justify-between border-b px-6 py-4">
              <h2 className="text-lg font-semibold">Request contingency drawdown</h2>
              <button onClick={() => setShowForm(false)} className="rounded-lg p-1.5 hover:bg-surface-active">
                <X className="h-5 w-5 text-text-muted" />
              </button>
            </div>
            <div className="flex-1 space-y-4 overflow-y-auto p-6">
              <div className="rounded-lg bg-status-atrisk-bg px-3 py-2 text-xs text-status-atrisk-fg">
                Available balance: <span className="font-bold">${fmt(balance.balance)}</span>
              </div>
              <div className="space-y-1.5">
                <label className="font-mono text-[10px] uppercase tracking-[0.09em] text-text-muted">Amount *</label>
                <input type="number" min="0" step="any"
                  value={form.amount}
                  onChange={(e) => setForm((p) => ({ ...p, amount: e.target.value }))}
                  placeholder="0.00"
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary"
                />
              </div>
              <div className="space-y-1.5">
                <label className="font-mono text-[10px] uppercase tracking-[0.09em] text-text-muted">BOQ Item (optional)</label>
                <select
                  value={form.boq_item_id}
                  onChange={(e) => setForm((p) => ({ ...p, boq_item_id: e.target.value }))}
                  className="w-full rounded-lg border border-border bg-background px-2 py-2 text-sm outline-none focus:border-primary"
                >
                  <option value="">— General contingency —</option>
                  {boqItems.map((i) => (
                    <option key={i.id} value={i.id}>{i.description}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="font-mono text-[10px] uppercase tracking-[0.09em] text-text-muted">Reason *</label>
                <textarea rows={4}
                  value={form.reason}
                  onChange={(e) => setForm((p) => ({ ...p, reason: e.target.value }))}
                  placeholder="Describe why this contingency drawdown is required…"
                  className="w-full resize-none rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary"
                />
              </div>
            </div>
            <div className="flex gap-2 border-t px-6 py-4">
              <Button onClick={handleCreate} disabled={saving || !form.amount || !form.reason} className="gap-1.5">
                {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                Submit Request
              </Button>
              <Button variant="outline" onClick={() => setShowForm(false)}>Cancel</Button>
            </div>
          </div>
        </div>
      )}

      {/* Drawdown table */}
      {drawdowns.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-line-hairline py-20 text-center">
          <Shield className="mb-3 h-9 w-9 text-text-faint" />
          <p className="text-sm font-medium text-text-muted">No drawdown requests yet</p>
          <p className="mt-1 text-xs text-text-faint">Use contingency only when unforeseen costs arise.</p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-line-hairline shadow-ds-1">
          <table className="w-full text-xs">
            <thead>
              <tr className="font-mono bg-surface-page text-[10px] uppercase tracking-[0.09em] text-text-faint">
                <th className="px-3 py-2 text-left">Date</th>
                <th className="px-3 py-2 text-left">Reason</th>
                <th className="px-3 py-2 text-left">BOQ item</th>
                <th className="px-3 py-2 text-right">Amount</th>
                <th className="px-3 py-2 text-center">Status</th>
                <th className="px-3 py-2 text-center">Action</th>
              </tr>
            </thead>
            <tbody>
              {drawdowns.map((d) => (
                <tr key={d.id} className="border-t border-line-hairline hover:bg-surface-hover/60">
                  <td className="px-3 py-2 text-text-muted">{d.created_at.slice(0, 10)}</td>
                  <td className="max-w-[200px] truncate px-3 py-2 text-text-body">{d.reason}</td>
                  <td className="max-w-[140px] truncate px-3 py-2 text-text-faint">
                    {(d.qs_boq_items as any)?.description ?? "General"}
                  </td>
                  <td className="px-3 py-2 text-right font-semibold text-status-atrisk-fg">${fmt(Number(d.amount))}</td>
                  <td className="px-3 py-2 text-center">
                    <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-medium capitalize", STATUS_CLS[d.status])}>
                      {d.status}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-center">
                    {d.status === "pending" && can("boq", "approve") && (
                      <div className="flex justify-center gap-1">
                        <Button size="sm" variant="outline" className="h-6 px-2 text-[10px] text-status-ontrack-fg hover:bg-status-ontrack-bg"
                          onClick={() => void handleDecision(d.id, "approved")}>Approve</Button>
                        <Button size="sm" variant="outline" className="h-6 px-2 text-[10px] text-status-blocked-fg hover:bg-status-blocked-bg"
                          onClick={() => void handleDecision(d.id, "rejected")}>Reject</Button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
