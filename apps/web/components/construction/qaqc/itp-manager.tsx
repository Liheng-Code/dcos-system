"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Plus, ChevronDown, ChevronRight, Trash2, CheckCircle2, Archive, Loader2, ListChecks } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  type Itp,
  type ItpItem,
  getItps,
  createItp,
  updateItpStatus,
  getItpItems,
  createItpItem,
  deleteItpItem,
} from "@/lib/construction/qaqc-service";
import { createClient } from "@/lib/supabase/client";
import { itpInspectionType, listCatalogueOptions, listProjectRequirements, type CatalogueOption, type Requirement } from "@/lib/planning/public";

type ItemForm = {
  activity: string; inspection_type: "hold" | "witness" | "review";
  responsible_party: string; acceptance_criteria: string; document_reference: string; tc_item_id: string;
};
const EMPTY_ITEM: ItemForm = { activity: "", inspection_type: "review", responsible_party: "", acceptance_criteria: "", document_reference: "", tc_item_id: "" };

/** ITP line fields from a Planning T&C item (Construction Work Library). */
function itemFromTc(tc: CatalogueOption): Omit<ItemForm, "responsible_party"> {
  return {
    activity: tc.name, inspection_type: itpInspectionType(tc.tc_type ?? "test"),
    acceptance_criteria: tc.acceptance_criteria ?? "", document_reference: tc.standard_ref ?? "", tc_item_id: tc.id,
  };
}

const TYPE_COLORS = {
  hold:    "bg-status-atrisk-bg text-status-atrisk-fg",
  witness: "bg-status-live-bg text-status-live-fg",
  review:  "bg-status-live-bg text-status-live-fg",
};

const STATUS_COLORS: Record<Itp["status"], string> = {
  draft:  "bg-status-draft-bg text-status-draft-fg",
  active: "bg-status-ontrack-bg text-status-ontrack-fg",
  closed: "bg-line-hairline text-text-muted",
};

interface Props {
  projectId: string;
}

export function ItpManager({ projectId }: Props) {
  const [itps, setItps] = useState<Itp[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [itemsMap, setItemsMap] = useState<Record<string, ItpItem[]>>({});
  const [loadingItems, setLoadingItems] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);

  // New ITP form
  const [form, setForm] = useState({ title: "", discipline: "", description: "" });
  const [saving, setSaving] = useState(false);

  // New item form (per ITP)
  const [itemForm, setItemForm] = useState<Record<string, ItemForm>>({});

  // Planning T&C catalogue and the T&C items this project's activities require (Construction Work Library).
  const db = useMemo(() => createClient(), []);
  const [tcOptions, setTcOptions] = useState<CatalogueOption[]>([]);
  const [tcRequired, setTcRequired] = useState<Requirement[] | null>(null);
  const [pickingFor, setPickingFor] = useState<string | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [adding, setAdding] = useState(false);
  useEffect(() => {
    let live = true;
    listCatalogueOptions(db, "tc").then((o) => { if (live) setTcOptions(o); }).catch(() => {});
    listProjectRequirements(db, projectId, { kinds: ["tc"] })
      .then((r) => { if (live) setTcRequired(r); })
      .catch(() => { if (live) setTcRequired([]); });
    return () => { live = false; };
  }, [db, projectId]);

  const load = useCallback(async () => {
    setLoading(true);
    try { setItps(await getItps(projectId)); }
    catch (e: any) { toast.error(e.message); }
    finally { setLoading(false); }
  }, [projectId]);

  useEffect(() => { void load(); }, [load]);

  async function loadItems(itpId: string) {
    if (itemsMap[itpId]) return;
    setLoadingItems(itpId);
    try { setItemsMap((prev) => ({ ...prev, [itpId]: [] })); }
    finally { /* placeholder so state is set */ }
    try {
      const items = await getItpItems(itpId);
      setItemsMap((prev) => ({ ...prev, [itpId]: items }));
    } catch (e: any) { toast.error(e.message); }
    finally { setLoadingItems(null); }
  }

  async function handleToggle(itpId: string) {
    if (expandedId === itpId) { setExpandedId(null); return; }
    setExpandedId(itpId);
    await loadItems(itpId);
  }

  async function handleCreateItp() {
    if (!form.title.trim()) return;
    setSaving(true);
    try {
      await createItp({ project_id: projectId, title: form.title.trim(), discipline: form.discipline || null, description: form.description || null });
      setForm({ title: "", discipline: "", description: "" });
      setShowCreate(false);
      await load();
      toast.success("ITP created");
    } catch (e: any) { toast.error(e.message); }
    finally { setSaving(false); }
  }

  async function handleStatusToggle(itp: Itp) {
    const next = itp.status === "draft" ? "active" : itp.status === "active" ? "closed" : "active";
    try {
      await updateItpStatus(itp.id, next);
      setItps((prev) => prev.map((i) => i.id === itp.id ? { ...i, status: next } : i));
    } catch (e: any) { toast.error(e.message); }
  }

  async function handleAddItem(itpId: string) {
    const f = itemForm[itpId];
    if (!f?.activity?.trim()) return;
    const nextSeq = (itemsMap[itpId]?.length ?? 0) + 1;
    try {
      const item = await createItpItem({
        itp_id: itpId,
        seq: nextSeq,
        activity: f.activity.trim(),
        inspection_type: f.inspection_type ?? "review",
        responsible_party: f.responsible_party || null,
        acceptance_criteria: f.acceptance_criteria || null,
        document_reference: f.document_reference || null,
        tc_item_id: f.tc_item_id || null,
      });
      setItemsMap((prev) => ({ ...prev, [itpId]: [...(prev[itpId] ?? []), item] }));
      setItemForm((prev) => ({ ...prev, [itpId]: EMPTY_ITEM }));
    } catch (e: any) { toast.error(e.message); }
  }

  /** T&C requirements of the project's activities (only those at the ITP's WBS node when it has one) not yet on this ITP. */
  function openRequirements(itp: Itp): Requirement[] {
    const onItp = new Set((itemsMap[itp.id] ?? []).map((i) => i.tc_item_id).filter(Boolean));
    return (tcRequired ?? []).filter((r) => !onItp.has(r.item.id) && (!itp.wbs_node_id || r.tasks.some((t) => t.wbs_node_id === itp.wbs_node_id)));
  }

  async function handleAddRequired(itp: Itp) {
    const reqs = openRequirements(itp).filter((r) => picked.has(r.item.id));
    if (!reqs.length) return;
    setAdding(true);
    try {
      let seq = itemsMap[itp.id]?.length ?? 0;
      const created: ItpItem[] = [];
      for (const r of reqs) {
        const fields = itemFromTc(r.item);
        created.push(await createItpItem({
          itp_id: itp.id, seq: ++seq, activity: fields.activity, inspection_type: fields.inspection_type, responsible_party: null,
          acceptance_criteria: fields.acceptance_criteria || null, document_reference: fields.document_reference || null, tc_item_id: fields.tc_item_id,
        }));
      }
      setItemsMap((prev) => ({ ...prev, [itp.id]: [...(prev[itp.id] ?? []), ...created] }));
      setPickingFor(null);
      setPicked(new Set());
      toast.success(`${created.length} T&C item${created.length === 1 ? "" : "s"} added`);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Could not add the T&C items"); }
    finally { setAdding(false); }
  }

  async function handleDeleteItem(itpId: string, itemId: string) {
    try {
      await deleteItpItem(itemId);
      setItemsMap((prev) => ({ ...prev, [itpId]: (prev[itpId] ?? []).filter((i) => i.id !== itemId) }));
    } catch (e: any) { toast.error(e.message); }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-6 w-6 animate-spin text-text-faint" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="text-sm text-text-muted">{itps.length} inspection and test plan{itps.length !== 1 ? "s" : ""}</div>
        <Button size="sm" onClick={() => setShowCreate(!showCreate)} className="gap-1.5">
          <Plus className="h-3.5 w-3.5" />
          New ITP
        </Button>
      </div>

      {/* Create form */}
      {showCreate && (
        <div className="rounded-xl border border-line-hairline bg-surface-page p-4 space-y-3">
          <div className="text-sm font-semibold">New Inspection & Test Plan</div>
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2 space-y-1">
              <label className="text-[10px] font-mono uppercase tracking-[0.09em]r text-text-muted">Title *</label>
              <input
                value={form.title}
                onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                placeholder="e.g. Structural Steel Inspection"
                className="w-full rounded-lg border border-border bg-surface-card px-3 py-2 text-sm outline-none focus:border-primary"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[10px] font-mono uppercase tracking-[0.09em]r text-text-muted">Discipline</label>
              <input
                value={form.discipline}
                onChange={(e) => setForm((p) => ({ ...p, discipline: e.target.value }))}
                placeholder="e.g. Structural"
                className="w-full rounded-lg border border-border bg-surface-card px-3 py-2 text-sm outline-none focus:border-primary"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[10px] font-mono uppercase tracking-[0.09em]r text-text-muted">Description</label>
              <input
                value={form.description}
                onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                placeholder="Optional"
                className="w-full rounded-lg border border-border bg-surface-card px-3 py-2 text-sm outline-none focus:border-primary"
              />
            </div>
          </div>
          <div className="flex gap-2">
            <Button size="sm" onClick={handleCreateItp} disabled={saving || !form.title.trim()}>
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
              Create
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setShowCreate(false)}>Cancel</Button>
          </div>
        </div>
      )}

      {/* ITP list */}
      {itps.length === 0 && (
        <div className="rounded-xl border border-dashed border-line-hairline py-16 text-center text-sm text-text-faint">
          No ITPs yet. Create your first Inspection & Test Plan.
        </div>
      )}

      {itps.map((itp) => {
        const expanded = expandedId === itp.id;
        const items = itemsMap[itp.id] ?? [];
        const f = itemForm[itp.id] ?? EMPTY_ITEM;
        const open = expanded ? openRequirements(itp) : [];

        return (
          <div key={itp.id} className="rounded-xl border border-line-hairline overflow-hidden">
            {/* ITP header */}
            <div
              className="flex cursor-pointer items-center gap-3 px-4 py-3 hover:bg-surface-hover"
              onClick={() => handleToggle(itp.id)}
            >
              {expanded
                ? <ChevronDown className="h-4 w-4 shrink-0 text-text-faint" />
                : <ChevronRight className="h-4 w-4 shrink-0 text-text-faint" />
              }
              <div className="flex-1 min-w-0">
                <div className="font-medium text-sm truncate">{itp.title}</div>
                {itp.discipline && (
                  <div className="text-[10px] text-text-muted">{itp.discipline}</div>
                )}
              </div>
              <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-medium capitalize", STATUS_COLORS[itp.status])}>
                {itp.status}
              </span>
              <button
                onClick={(e) => { e.stopPropagation(); handleStatusToggle(itp); }}
                title={itp.status === "draft" ? "Activate" : itp.status === "active" ? "Close" : "Re-activate"}
                className="rounded p-1 hover:bg-surface-active"
              >
                {itp.status === "closed"
                  ? <Archive className="h-4 w-4 text-text-faint" />
                  : <CheckCircle2 className="h-4 w-4 text-text-faint" />
                }
              </button>
            </div>

            {/* ITP items */}
            {expanded && (
              <div className="border-t border-line-hairline">
                {loadingItems === itp.id ? (
                  <div className="flex justify-center py-6"><Loader2 className="h-4 w-4 animate-spin text-text-faint" /></div>
                ) : (
                  <>
                    {items.length > 0 && (
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="border-b bg-surface-page text-[10px] font-mono uppercase tracking-[0.09em]r text-text-muted">
                            <th className="px-3 py-2 text-left w-6">#</th>
                            <th className="px-3 py-2 text-left">Activity</th>
                            <th className="px-3 py-2 text-center w-24">Type</th>
                            <th className="px-3 py-2 text-left">Responsible</th>
                            <th className="px-3 py-2 text-left">Criteria</th>
                            <th className="px-3 py-2 w-8" />
                          </tr>
                        </thead>
                        <tbody>
                          {items.map((item) => (
                            <tr key={item.id} className="border-b border-line-hairline last:border-0 hover:bg-surface-hover/60">
                              <td className="px-3 py-2 text-text-faint">{item.seq}</td>
                              <td className="px-3 py-2 font-medium">
                                {item.activity}
                                {item.tc_item_id && <span className="ml-1.5 rounded bg-trade-finishes/10 px-1.5 py-0.5 text-[9px] font-medium text-trade-finishes" title="From the Planning T&C library">T&C</span>}
                              </td>
                              <td className="px-3 py-2 text-center">
                                <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-medium capitalize", TYPE_COLORS[item.inspection_type])}>
                                  {item.inspection_type}
                                </span>
                              </td>
                              <td className="px-3 py-2 text-text-muted">{item.responsible_party ?? "—"}</td>
                              <td className="px-3 py-2 text-text-muted max-w-[200px] truncate">{item.acceptance_criteria ?? "—"}</td>
                              <td className="px-3 py-2">
                                <button onClick={() => handleDeleteItem(itp.id, item.id)} className="rounded p-1 hover:bg-status-blocked-bg">
                                  <Trash2 className="h-3.5 w-3.5 text-text-faint hover:text-status-blocked-fg" />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}

                    {/* T&C required by the project's activities (Construction Work Library) */}
                    {tcRequired && open.length > 0 && (
                      <div className="border-b border-line-hairline bg-trade-finishes/10 p-3 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 text-xs text-trade-finishes">
                            <ListChecks className="h-3.5 w-3.5" />
                            {open.length} T&C item{open.length === 1 ? "" : "s"} required by {itp.wbs_node_id ? "activities at this ITP's WBS location" : "this project's activities"} {open.length === 1 ? "is" : "are"} not on this ITP yet.
                          </div>
                          {pickingFor !== itp.id && (
                            <Button size="sm" variant="outline" onClick={() => { setPickingFor(itp.id); setPicked(new Set(open.map((r) => r.item.id))); }}>Add from activities</Button>
                          )}
                        </div>
                        {pickingFor === itp.id && (
                          <>
                            <div className="max-h-56 overflow-auto rounded-lg border border-trade-finishes/30 bg-surface-card">
                              {open.map((r) => (
                                <label key={r.item.id} className="flex cursor-pointer items-start gap-2 border-b border-line-hairline px-3 py-1.5 text-xs last:border-0 hover:bg-surface-hover">
                                  <input
                                    type="checkbox" className="mt-0.5" checked={picked.has(r.item.id)}
                                    onChange={(e) => setPicked((prev) => { const n = new Set(prev); if (e.target.checked) n.add(r.item.id); else n.delete(r.item.id); return n; })}
                                  />
                                  <span className="min-w-0">
                                    <span className="font-mono text-text-faint">{r.item.code}</span> <span className="font-medium">{r.item.name}</span>
                                    <span className="block truncate text-[10px] text-text-muted">
                                      For {r.tasks.slice(0, 3).map((t) => t.task_name).join(", ")}{r.tasks.length > 3 ? ` +${r.tasks.length - 3} more` : ""}
                                    </span>
                                  </span>
                                </label>
                              ))}
                            </div>
                            <div className="flex gap-2">
                              <Button size="sm" disabled={adding || picked.size === 0} onClick={() => handleAddRequired(itp)}>
                                {adding && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Add {picked.size} item{picked.size === 1 ? "" : "s"}
                              </Button>
                              <Button size="sm" variant="ghost" onClick={() => setPickingFor(null)}>Cancel</Button>
                            </div>
                          </>
                        )}
                      </div>
                    )}

                    {/* Add item form */}
                    <div className="bg-surface-page p-3 space-y-2">
                      <div className="text-[10px] font-medium font-mono uppercase tracking-[0.09em]r text-text-muted">Add checklist item</div>
                      {tcOptions.length > 0 && (
                        <select
                          value={f.tc_item_id}
                          onChange={(e) => {
                            const tc = tcOptions.find((o) => o.id === e.target.value);
                            setItemForm((p) => ({ ...p, [itp.id]: tc ? { ...f, ...itemFromTc(tc) } : { ...f, tc_item_id: "" } }));
                          }}
                          className="w-full rounded-lg border border-border bg-surface-card px-2 py-1.5 text-xs outline-none focus:border-primary"
                        >
                          <option value="">From the Planning T&C library (optional): pick to fill the fields…</option>
                          {tcOptions.map((o) => <option key={o.id} value={o.id}>{o.code} — {o.name}</option>)}
                        </select>
                      )}
                      <div className="grid grid-cols-3 gap-2">
                        <div className="col-span-2">
                          <input
                            value={f.activity}
                            onChange={(e) => setItemForm((p) => ({ ...p, [itp.id]: { ...f, activity: e.target.value } }))}
                            placeholder="Activity description *"
                            className="w-full rounded-lg border border-border bg-surface-card px-2 py-1.5 text-xs outline-none focus:border-primary"
                          />
                        </div>
                        <div>
                          <select
                            value={f.inspection_type}
                            onChange={(e) => setItemForm((p) => ({ ...p, [itp.id]: { ...f, inspection_type: e.target.value as "hold" | "witness" | "review" } }))}
                            className="w-full rounded-lg border border-border bg-surface-card px-2 py-1.5 text-xs outline-none focus:border-primary"
                          >
                            <option value="hold">Hold point</option>
                            <option value="witness">Witness point</option>
                            <option value="review">Review point</option>
                          </select>
                        </div>
                        <div>
                          <input
                            value={f.responsible_party}
                            onChange={(e) => setItemForm((p) => ({ ...p, [itp.id]: { ...f, responsible_party: e.target.value } }))}
                            placeholder="Responsible party"
                            className="w-full rounded-lg border border-border bg-surface-card px-2 py-1.5 text-xs outline-none focus:border-primary"
                          />
                        </div>
                        <div>
                          <input
                            value={f.acceptance_criteria}
                            onChange={(e) => setItemForm((p) => ({ ...p, [itp.id]: { ...f, acceptance_criteria: e.target.value } }))}
                            placeholder="Acceptance criteria"
                            className="w-full rounded-lg border border-border bg-surface-card px-2 py-1.5 text-xs outline-none focus:border-primary"
                          />
                        </div>
                        <div>
                          <input
                            value={f.document_reference}
                            onChange={(e) => setItemForm((p) => ({ ...p, [itp.id]: { ...f, document_reference: e.target.value } }))}
                            placeholder="Doc reference"
                            className="w-full rounded-lg border border-border bg-surface-card px-2 py-1.5 text-xs outline-none focus:border-primary"
                          />
                        </div>
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        className="gap-1"
                        disabled={!f.activity?.trim()}
                        onClick={() => handleAddItem(itp.id)}
                      >
                        <Plus className="h-3 w-3" />
                        Add item
                      </Button>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        );
      })}

      {/* Legend */}
      <div className="flex gap-4 pt-1 text-[10px] text-text-muted">
        <span className="flex items-center gap-1.5"><span className="inline-block h-2 w-2 rounded-[1px] bg-status-blocked-dot" />Hold Point — work stops until inspector approves</span>
        <span className="flex items-center gap-1.5"><span className="inline-block h-2 w-2 rounded-[1px] bg-status-atrisk-dot" />Witness Point — inspector notified, work may continue if no-show</span>
        <span className="flex items-center gap-1.5"><span className="inline-block h-2 w-2 rounded-[1px] bg-blueprint-50" />Review Point — documentation review only</span>
      </div>
    </div>
  );
}
