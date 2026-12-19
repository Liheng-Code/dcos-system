"use client";

import { useState } from "react";
import { ArrowUpToLine, GitBranchPlus, Link2, Loader2, Pencil, RefreshCw, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  boqUnitRate, isInstalledCostSnapshot, updateBoqItem, wbsNodePath, type BudgetCode, type WbsProjectNode,
} from "@/lib/qs/tender-cost-service";
import { alternateAmount, alternateDelta, type TenderBoqItemAlternate } from "@/lib/qs/boq-alternates";
import { deltaClass, formatDelta } from "./boq-alternate-rows";
import { elementOf, locationOf, rateParts, UNCODED, type BoqLine } from "./boq-columns";

const fmt = (n: number) => Number(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const SOURCE_LABEL: Record<string, string> = {
  manual: "Typed in by hand",
  price_list: "Tender price list",
  dwl_work_item: "Cost Library work item",
  dwl_assembly: "Cost Library assembly",
};

interface Props {
  line: BoqLine;
  alternates: TenderBoqItemAlternate[];
  staleness: { rateChangedSincePriced: boolean; libraryPriceExpired: boolean };
  budgetCodes: BudgetCode[];
  /** The project's WBS nodes in tree order, for placing the line. */
  wbsNodes: WbsProjectNode[];
  canEdit: boolean;
  /** May change the line's WBS node (also on a locked tender: it is not pricing). */
  canPlace: boolean;
  canDelete: boolean;
  canEditAlt: boolean;
  canRefresh: boolean;
  refreshing: boolean;
  maxHeight?: number;
  onClose: () => void;
  onSaved: () => void;
  onDelete: () => Promise<void>;
  onRefresh: () => void;
  onAddAlt: () => void;
  onEditAlt: (alt: TenderBoqItemAlternate) => void;
  onDeleteAlt: (alt: TenderBoqItemAlternate) => void;
  onPromoteAlt: (alt: TenderBoqItemAlternate) => void;
  onOpenMapping: () => void;
}

function Section({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="space-y-2 border-t border-border px-4 py-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 text-xs">
      <span className="shrink-0 text-muted-foreground">{label}</span>
      <span className="min-w-0 text-right">{children}</span>
    </div>
  );
}

/** How deep a node sits, for indenting the WBS pick. */
function depthOf(node: WbsProjectNode, nodes: readonly WbsProjectNode[]): number {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  let d = 0;
  for (let n = node.parent_id ? byId.get(node.parent_id) : undefined; n && d < 20; n = n.parent_id ? byId.get(n.parent_id) : undefined) d++;
  return d;
}

const INPUT = "w-full rounded-md border border-border bg-background px-2 py-1 text-xs outline-hidden focus:border-primary";

/** Everything about one BOQ line, beside the list: what it costs, how the rate is built, where it came from,
 *  its BOQ item link and alternates. Editing and deleting happen here instead of on every row. */
export function BoqLinePanel(p: Props) {
  const { line } = p;
  const r = rateParts(line);
  const el = elementOf(line);
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [nodeChoice, setNodeChoice] = useState(line.wbs_node_id ?? "");
  const fromLine = () => ({
    description: line.description,
    quantity: String(line.quantity ?? 0),
    budget_code_id: line.budget_code_id ?? "",
    labor_net_cost: String(r.laborNet),
    labor_margin_pct: String(r.laborMargin),
    material_net_cost: String(r.materialNet),
    material_margin_pct: String(r.materialMargin),
  });
  const [form, setForm] = useState(fromLine);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));
  const num = (s: string) => (Number.isFinite(parseFloat(s)) ? parseFloat(s) : 0);
  const netChanged = num(form.labor_net_cost) !== r.laborNet || num(form.material_net_cost) !== r.materialNet;
  const rateChanged = netChanged || num(form.labor_margin_pct) !== r.laborMargin || num(form.material_margin_pct) !== r.materialMargin;
  const newRate = boqUnitRate(num(form.labor_net_cost), num(form.labor_margin_pct), num(form.material_net_cost), num(form.material_margin_pct));

  async function save() {
    const payload: Parameters<typeof updateBoqItem>[1] = {};
    if (form.description.trim() !== line.description) payload.description = form.description.trim();
    if (num(form.quantity) !== Number(line.quantity ?? 0)) payload.quantity = num(form.quantity);
    if ((form.budget_code_id || null) !== line.budget_code_id) payload.budget_code_id = form.budget_code_id || null;
    if (rateChanged) {
      // Only send what changed: a net-cost edit turns the line into a hand-priced one (updateBoqItem).
      if (num(form.labor_net_cost) !== r.laborNet) payload.labor_net_cost = num(form.labor_net_cost);
      if (num(form.material_net_cost) !== r.materialNet) payload.material_net_cost = num(form.material_net_cost);
      if (num(form.labor_margin_pct) !== r.laborMargin) payload.labor_margin_pct = num(form.labor_margin_pct);
      if (num(form.material_margin_pct) !== r.materialMargin) payload.material_margin_pct = num(form.material_margin_pct);
      payload.unit_rate = newRate;
    }
    if (Object.keys(payload).length === 0) { setEditing(false); return; }
    setBusy(true);
    try {
      await updateBoqItem(line.id, payload);
      toast.success("Line saved");
      setEditing(false);
      p.onSaved();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to save the line");
    } finally {
      setBusy(false);
    }
  }

  async function saveNode() {
    if ((nodeChoice || null) === (line.wbs_node_id ?? null)) { setPlacing(false); return; }
    setBusy(true);
    try {
      await updateBoqItem(line.id, { wbs_node_id: nodeChoice || null });
      toast.success(nodeChoice ? "Line placed on the WBS node" : "Node cleared: the line's location places it again");
      setPlacing(false);
      p.onSaved();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to place the line");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    try {
      await p.onDelete();
    } finally {
      setBusy(false);
    }
  }

  const wbsPath = wbsNodePath(line.wbs_node_id, p.wbsNodes);
  const linked = !!line.dwl_work_item_id;
  const review = linked && line.dwl_match_status === "auto";
  const source = isInstalledCostSnapshot(line.rate_build_up) ? "Cost Library (installed cost)" : SOURCE_LABEL[line.rate_source] ?? line.rate_source;

  return (
    <aside
      aria-label="Line details"
      style={{ maxHeight: p.maxHeight }}
      className="flex w-[360px] shrink-0 flex-col overflow-hidden rounded-lg border border-border bg-surface-card"
    >
      <header className="flex items-start gap-2 px-4 py-3">
        <div className="min-w-0 flex-1">
          <p className="text-[11px] text-muted-foreground">{line.item_code}</p>
          <h2 className="text-sm font-semibold leading-snug">{line.description}</h2>
        </div>
        <button type="button" onClick={p.onClose} aria-label="Close line details" className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground">
          <X className="h-4 w-4" />
        </button>
      </header>

      <div className="flex-1 overflow-y-auto">
        {editing ? (
          <Section title="Edit line">
            <div className="space-y-2">
              <label className="block space-y-1 text-xs"><span className="text-muted-foreground">Description</span>
                <input value={form.description} onChange={set("description")} className={INPUT} />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="block space-y-1 text-xs"><span className="text-muted-foreground">Quantity ({line.unit})</span>
                  <input type="number" step="any" value={form.quantity} onChange={set("quantity")} className={INPUT} />
                </label>
                <label className="block space-y-1 text-xs"><span className="text-muted-foreground">Budget code</span>
                  <select value={form.budget_code_id} onChange={set("budget_code_id")} className={INPUT}>
                    <option value="">None</option>
                    {p.budgetCodes.map((c) => <option key={c.id} value={c.id}>{c.code} — {c.description}</option>)}
                  </select>
                </label>
                <label className="block space-y-1 text-xs"><span className="text-muted-foreground">Labour net ($)</span>
                  <input type="number" step="any" value={form.labor_net_cost} onChange={set("labor_net_cost")} className={INPUT} />
                </label>
                <label className="block space-y-1 text-xs"><span className="text-muted-foreground">Labour margin (%)</span>
                  <input type="number" step="any" value={form.labor_margin_pct} onChange={set("labor_margin_pct")} className={INPUT} />
                </label>
                <label className="block space-y-1 text-xs"><span className="text-muted-foreground">Material net ($)</span>
                  <input type="number" step="any" value={form.material_net_cost} onChange={set("material_net_cost")} className={INPUT} />
                </label>
                <label className="block space-y-1 text-xs"><span className="text-muted-foreground">Material margin (%)</span>
                  <input type="number" step="any" value={form.material_margin_pct} onChange={set("material_margin_pct")} className={INPUT} />
                </label>
              </div>
              {rateChanged && (
                <p className="text-xs text-muted-foreground">
                  New rate ${fmt(newRate)} · amount ${fmt(newRate * num(form.quantity))}.
                  {netChanged && line.rate_source !== "manual" && " Changing a net cost makes this a hand-priced line: it can no longer be refreshed from its library."}
                </p>
              )}
              <div className="flex justify-end gap-2 pt-1">
                <Button size="sm" variant="outline" onClick={() => setEditing(false)} disabled={busy}>Cancel</Button>
                <Button size="sm" onClick={save} disabled={busy || !form.description.trim()}>
                  {busy && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}Save
                </Button>
              </div>
            </div>
          </Section>
        ) : (
          <>
            <div className="grid grid-cols-3 gap-2 border-t border-border px-4 py-3">
              <div><p className="text-[11px] text-muted-foreground">Quantity</p><p className="text-sm font-semibold tabular-nums">{fmt(line.quantity)} <span className="text-xs font-normal">{line.unit}</span></p></div>
              <div><p className="text-[11px] text-muted-foreground">Rate</p><p className="text-sm font-semibold tabular-nums">${fmt(r.totalRate)}</p></div>
              <div><p className="text-[11px] text-muted-foreground">Amount</p><p className="text-sm font-semibold tabular-nums">${fmt(line.total_amount ?? 0)}</p></div>
            </div>

            <Section title="Where it sits">
              <Row label="Budget code">
                {line._budgetCode === UNCODED ? <span className="text-status-atrisk-fg">None yet</span> : `${line._budgetCode} — ${line._budgetName}`}
              </Row>
              <Row label="Location">{locationOf(line)}</Row>
              {placing ? (
                <div className="space-y-1.5">
                  <label className="block space-y-1 text-xs"><span className="text-muted-foreground">WBS node</span>
                    <select value={nodeChoice} onChange={(e) => setNodeChoice(e.target.value)} className={INPUT} aria-label="WBS node">
                      <option value="">From the location (automatic)</option>
                      {p.wbsNodes.map((n) => (
                        <option key={n.id} value={n.id}>{"\u00a0\u00a0".repeat(depthOf(n, p.wbsNodes))}{n.wbs_code} {n.wbs_name}</option>
                      ))}
                    </select>
                  </label>
                  <div className="flex justify-end gap-2">
                    <Button size="sm" variant="outline" onClick={() => { setNodeChoice(line.wbs_node_id ?? ""); setPlacing(false); }} disabled={busy}>Cancel</Button>
                    <Button size="sm" onClick={saveNode} disabled={busy}>
                      {busy && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}Save
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="flex items-baseline justify-between gap-3 text-xs">
                  <span className="shrink-0 text-muted-foreground">WBS node</span>
                  <span className="min-w-0 text-right">
                    {wbsPath
                      ? <>{wbsPath}<span className="ml-1 text-muted-foreground">({line.wbs_node_source === "manual" ? "picked" : "from location"})</span></>
                      : <span className="text-status-atrisk-fg">Not placed yet</span>}
                    {p.canPlace && p.wbsNodes.length > 0 && (
                      <button type="button" onClick={() => { setNodeChoice(line.wbs_node_source === "manual" ? line.wbs_node_id ?? "" : ""); setPlacing(true); }}
                        className="ml-2 text-primary hover:underline">Change</button>
                    )}
                  </span>
                </div>
              )}
              <Row label="Element">{[el.main, el.sub].filter(Boolean).join(" › ") || "—"}</Row>
              {line.discipline && <Row label="Discipline">{line.discipline}</Row>}
            </Section>

            <Section title="Rate build-up">
              <table className="w-full text-xs tabular-nums">
                <thead className="text-[11px] text-muted-foreground">
                  <tr><th className="text-left font-normal" /><th className="text-right font-normal">Net</th><th className="text-right font-normal">Margin</th><th className="text-right font-normal">Rate</th></tr>
                </thead>
                <tbody>
                  <tr><td className="py-0.5">Labour</td><td className="text-right">${fmt(r.laborNet)}</td><td className="text-right">{fmt(r.laborMargin)}%</td><td className="text-right">${fmt(r.laborRate)}</td></tr>
                  <tr><td className="py-0.5">Material</td><td className="text-right">${fmt(r.materialNet)}</td><td className="text-right">{fmt(r.materialMargin)}%</td><td className="text-right">${fmt(r.materialRate)}</td></tr>
                  <tr className="border-t border-border font-semibold"><td className="pt-1">Total</td><td /><td /><td className="pt-1 text-right">${fmt(r.totalRate)}</td></tr>
                </tbody>
              </table>
            </Section>

            <Section
              title="Source"
              action={p.canRefresh && (
                <Button size="sm" variant="ghost" onClick={p.onRefresh} disabled={p.refreshing}>
                  {p.refreshing ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="mr-1 h-3.5 w-3.5" />}Refresh from library
                </Button>
              )}
            >
              <Row label="Priced from">{source}</Row>
              {(p.staleness.rateChangedSincePriced || p.staleness.libraryPriceExpired) && (
                <div className="flex flex-wrap justify-end gap-1">
                  {p.staleness.rateChangedSincePriced && <Badge variant="outline" className="border-status-atrisk-line bg-status-atrisk-bg text-status-atrisk-fg">Library rate changed since priced</Badge>}
                  {p.staleness.libraryPriceExpired && <Badge variant="outline" className="text-muted-foreground">Library price expired</Badge>}
                </div>
              )}
              {line.notes && <p className="text-xs text-muted-foreground">{line.notes}</p>}
            </Section>

            <Section
              title="BOQ item link"
              action={<Button size="sm" variant="ghost" onClick={p.onOpenMapping}><Link2 className="mr-1 h-3.5 w-3.5" />Map lines</Button>}
            >
              <p className="text-xs">
                {review ? <span className="text-status-atrisk-fg">Linked automatically — needs review</span>
                  : linked ? <span className="text-status-ontrack-fg">Linked to a BOQ item</span>
                  : line.dwl_assembly_id ? "Priced from an assembly"
                  : <span className="text-muted-foreground">Not linked. The programme can&apos;t use this line until it is.</span>}
              </p>
            </Section>

            <Section
              title={`Alternates${p.alternates.length ? ` (${p.alternates.length})` : ""}`}
              action={p.canEditAlt && <Button size="sm" variant="ghost" onClick={p.onAddAlt}><GitBranchPlus className="mr-1 h-3.5 w-3.5" />Add</Button>}
            >
              {p.alternates.length === 0 ? (
                <p className="text-xs text-muted-foreground">None. An alternate prices another option for this line as a memo; it is not in the tender total.</p>
              ) : (
                <ul className="space-y-2">
                  {p.alternates.map((alt) => {
                    const delta = alternateDelta(line.quantity, alt.unit_rate, line.total_amount ?? 0);
                    return (
                      <li key={alt.id} className="rounded-md border border-border p-2 text-xs">
                        <div className="flex items-baseline gap-1.5">
                          <span className="font-medium text-trade-finishes">Alt {alt.alt_no}</span>
                          <span className="min-w-0 flex-1 truncate">{alt.description}</span>
                        </div>
                        <div className="mt-1 flex items-center justify-between gap-2 tabular-nums">
                          <span className="text-muted-foreground">${fmt(alt.unit_rate)} · ${fmt(alternateAmount(line.quantity, alt.unit_rate))}</span>
                          <span className={deltaClass(delta)}>{formatDelta(delta)}</span>
                        </div>
                        {p.canEditAlt && (
                          <div className="mt-1.5 flex justify-end gap-1">
                            <Button size="sm" variant="ghost" onClick={() => p.onPromoteAlt(alt)}><ArrowUpToLine className="mr-1 h-3.5 w-3.5" />Make base</Button>
                            <Button size="sm" variant="ghost" onClick={() => p.onEditAlt(alt)} aria-label={`Edit Alt ${alt.alt_no}`}><Pencil className="h-3.5 w-3.5" /></Button>
                            <Button size="sm" variant="ghost" onClick={() => p.onDeleteAlt(alt)} aria-label={`Delete Alt ${alt.alt_no}`}><Trash2 className="h-3.5 w-3.5" /></Button>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </Section>
          </>
        )}
      </div>

      {!editing && (p.canEdit || p.canDelete) && (
        <footer className="flex items-center justify-between gap-2 border-t border-border px-4 py-2.5">
          {confirmDelete ? (
            <>
              <span className="text-xs text-status-blocked-fg">Delete this line?</span>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" onClick={() => setConfirmDelete(false)} disabled={busy}>Cancel</Button>
                <Button size="sm" variant="destructive" onClick={remove} disabled={busy}>
                  {busy && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}Delete
                </Button>
              </div>
            </>
          ) : (
            <>
              {p.canDelete ? (
                <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(true)} className="text-status-blocked-fg">
                  <Trash2 className="mr-1 h-3.5 w-3.5" />Delete
                </Button>
              ) : <span />}
              {p.canEdit && <Button size="sm" variant="outline" onClick={() => { setForm(fromLine()); setEditing(true); }}><Pencil className="mr-1 h-3.5 w-3.5" />Edit line</Button>}
            </>
          )}
        </footer>
      )}
    </aside>
  );
}
