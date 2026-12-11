"use client";

import { useEffect, useState, useCallback } from "react";
import { Loader2, Plus, Trash2, Pencil, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  getBidSummaries, createBidSummaryRevision, updateBidSummary, deleteBidSummary, recalculateBidSummaryFromBoq,
  type TenderBidSummary,
} from "@/lib/qs/tender-cost-service";
import { useTenderPermissions } from "@/hooks/use-tender-permissions";
import { EmptyState, Loading, PageBar, money } from "./summary-ui";

const STATUS_TONE: Record<string, string> = {
  draft: "border-border bg-muted text-muted-foreground",
  review: "border-status-atrisk-line bg-status-atrisk-bg text-status-atrisk-fg",
  final: "border-status-ontrack-line bg-status-ontrack-bg text-status-ontrack-fg",
  submitted: "border-status-complete-line bg-status-complete-bg text-status-complete-fg",
};

/** The steps from direct works to the tender price, as on the printed cover. */
function buildUp(bs: TenderBidSummary): [string, number, boolean?][] {
  // From the stored price, so subtotal + VAT always equals the tender price (summing rounded parts can be a cent off).
  const beforeVat = Number(bs.total_bid_price) - Number(bs.vat_amount);
  return [
    ["Direct works", Number(bs.direct_cost)],
    ["Preliminaries", Number(bs.preliminaries)],
    ["Subcontract", Number(bs.subcontract_cost)],
    [`Overhead (${bs.overhead_pct}%)`, Number(bs.overhead_amount)],
    ["Contingency", Number(bs.contingency)],
    ["Risk allowance", Number(bs.risk_allowance)],
    [`Profit (${bs.profit_pct}%)`, Number(bs.profit_amount)],
    ["Subtotal before VAT", beforeVat, true],
    [`VAT (${bs.vat_pct}%)`, Number(bs.vat_amount)],
  ];
}


export function BidSummaryTab({ tenderId }: { tenderId: string }) {
  const [summaries, setSummaries] = useState<TenderBidSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [recalculatingId, setRecalculatingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [editForm, setEditForm] = useState<Record<string, any>>({});

  const { can } = useTenderPermissions();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setSummaries(await getBidSummaries(tenderId));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to load bid summaries");
    } finally {
      setLoading(false);
    }
  }, [tenderId]);

  useEffect(() => { load(); }, [load]);

  async function handleCreate() {
    setSaving(true);
    try {
      await createBidSummaryRevision(tenderId);
      toast.success("Bid summary revision created");
      load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to create revision");
    } finally {
      setSaving(false);
    }
  }

  async function handleRecalculate(id: string) {
    setRecalculatingId(id);
    try {
      await recalculateBidSummaryFromBoq(tenderId, id);
      toast.success("Direct Works & Preliminaries recalculated from BOQ");
      load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Recalculation failed");
    } finally {
      setRecalculatingId(null);
    }
  }

  async function handleSave(id: string) {
    const form = editForm[id];
    if (!form) return;
    setSaving(true);
    try {
      await updateBidSummary(id, {
        direct_cost: parseFloat(form.direct_cost) || 0,
        preliminaries: parseFloat(form.preliminaries) || 0,
        subcontract_cost: parseFloat(form.subcontract_cost) || 0,
        overhead_pct: parseFloat(form.overhead_pct) || 0,
        profit_pct: parseFloat(form.profit_pct) || 0,
        contingency: parseFloat(form.contingency) || 0,
        risk_allowance: parseFloat(form.risk_allowance) || 0,
        vat_pct: parseFloat(form.vat_pct) || 0,
        status: form.status,
        notes: form.notes || null,
      });
      toast.success("Bid summary updated");
      setEditingId(null);
      load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to update");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    if (!confirm("Delete this bid summary revision?")) return;
    setDeletingId(id);
    try {
      await deleteBidSummary(id);
      toast.success("Bid summary deleted");
      setSummaries((prev) => prev.filter((b) => b.id !== id));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to delete");
    } finally {
      setDeletingId(null);
    }
  }

  if (loading) return <Loading />;

  return (
    <div className="space-y-4">
      <PageBar title="Bid" note="Each revision builds the tender price from the BOQ. Budget and Cover use the newest one.">
        {can("tender_bid_summary", "can_create") && (
          <Button size="sm" onClick={handleCreate} disabled={saving}>
            <Plus className="mr-1 h-4 w-4" /> New revision
          </Button>
        )}
      </PageBar>

      {summaries.length === 0 ? (
        <EmptyState title="No bid revision yet">Create one to turn the BOQ into a tender price.</EmptyState>
      ) : (
        <div className="space-y-3">
          {summaries.map((bs) => (
            <Card key={bs.id}>
              <CardContent className="p-4">
                {editingId === bs.id ? (
                  <div className="space-y-3">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
                      {([
                        ["direct_cost", "Direct Cost"], ["preliminaries", "Preliminaries"], ["subcontract_cost", "Subcontract Cost"],
                        ["overhead_pct", "Overhead %"], ["profit_pct", "Profit %"], ["contingency", "Contingency"],
                        ["risk_allowance", "Risk Allowance"], ["vat_pct", "VAT %"],
                      ] as const).map(([key, label]) => (
                        <div key={key} className="space-y-1">
                          <label className="text-xs">{label}</label>
                          <input
                            type="number"
                            value={editForm[bs.id]?.[key] ?? (bs as unknown as Record<string, unknown>)[key] as number}
                            onChange={(e) => setEditForm({ ...editForm, [bs.id]: { ...editForm[bs.id], [key]: e.target.value } })}
                            className="w-full rounded border border-border bg-background px-2 py-1 text-sm"
                          />
                        </div>
                      ))}
                      <div className="space-y-1">
                        <label className="text-xs">Status</label>
                        <select
                          value={editForm[bs.id]?.status ?? bs.status}
                          onChange={(e) => setEditForm({ ...editForm, [bs.id]: { ...editForm[bs.id], status: e.target.value } })}
                          className="w-full rounded border border-border bg-background px-2 py-1 text-sm"
                        >
                          <option value="draft">Draft</option><option value="review">Review</option><option value="final">Final</option><option value="submitted">Submitted</option>
                        </select>
                      </div>
                    </div>
                    <div className="flex justify-end gap-2">
                      <Button variant="outline" size="sm" onClick={() => setEditingId(null)}>Cancel</Button>
                      <Button size="sm" onClick={() => handleSave(bs.id)} disabled={saving}>{saving && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Save</Button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="mb-3 flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold">Revision {bs.revision_no}</p>
                      <span className={`rounded-full border px-2 py-0.5 text-xs font-medium capitalize ${STATUS_TONE[bs.status] ?? STATUS_TONE.draft}`}>
                        {bs.status.replace(/_/g, " ")}
                      </span>
                      <div className="ml-auto flex flex-wrap items-center gap-1.5">
                        <Button size="sm" variant="outline" onClick={() => handleRecalculate(bs.id)} disabled={recalculatingId === bs.id}
                          title="Take direct works and preliminaries from the BOQ again">
                          {recalculatingId === bs.id ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="mr-1 h-3.5 w-3.5" />}
                          Recalculate from BOQ
                        </Button>
                        {can("tender_bid_summary", "submit") && (
                          <Button size="sm" variant="outline" onClick={() => { setEditingId(bs.id); setEditForm({ ...editForm, [bs.id]: {} }); }}>
                            <Pencil className="mr-1 h-3.5 w-3.5" /> Edit
                          </Button>
                        )}
                        <Button size="sm" variant="ghost" onClick={() => handleDelete(bs.id)} disabled={deletingId === bs.id}
                          className="text-muted-foreground hover:text-status-blocked-fg" aria-label={`Delete revision ${bs.revision_no}`}>
                          {deletingId === bs.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                        </Button>
                      </div>
                    </div>
                    <div className="grid gap-4 md:grid-cols-[1fr_auto]">
                      <dl className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-1 text-sm sm:max-w-md">
                        {buildUp(bs).map(([label, amount, strong]) => (
                          <div key={label} className={`contents ${strong ? "font-semibold" : ""}`}>
                            <dt className={strong ? "border-t border-border pt-1" : "text-muted-foreground"}>{label}</dt>
                            <dd className={`text-right tabular-nums ${strong ? "border-t border-border pt-1" : ""}`}>{money(amount)}</dd>
                          </div>
                        ))}
                      </dl>
                      <div className="self-end rounded-lg bg-surface-sunken px-4 py-3 text-right">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Tender price</p>
                        <p className="text-2xl font-semibold tabular-nums">{money(bs.total_bid_price)}</p>
                      </div>
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
