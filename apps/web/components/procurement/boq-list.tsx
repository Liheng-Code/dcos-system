"use client";

// Read-only view of the contract BOQ for Procurement (G9). The BOQ is owned by
// Quantity Surveying: lines are added, changed and approved in QS › BOQ. This page
// shows each line's procurement position from qs_v_boq_requisition_status.

import { useEffect, useState } from "react";
import Link from "next/link";
import { listBoqRequisitionStatusByProjectId, listQsBoqSectionsByProjectId } from "@/lib/procurement/procurement-queries";
import { Search, Loader2, ChevronDown, ChevronRight, Building2, ExternalLink, Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { useProject } from "@/components/dashboard/project-context";

interface Section {
  id: string;
  section_code: string | null;
  title: string;
  seq: number;
}

interface BoqLine {
  boq_item_id: string;
  boq_section_id: string | null;
  seq: number;
  item_no: string | null;
  item_code: string | null;
  description: string;
  unit: string;
  revised_quantity: number | null;
  boq_quantity: number;
  revised_amount: number | null;
  total_amount: number;
  budget_code_letter: string | null;
  requisitioned_quantity: number;
  ordered_quantity: number;
  delivered_quantity: number;
  remaining_quantity: number;
  committed_amount: number | null;
}

const NO_SECTION = "__none__";

function money(n: number) {
  return `$${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
function qty(n: number | null | undefined) {
  return Number(n ?? 0).toLocaleString(undefined, { maximumFractionDigits: 3 });
}

export function BoqList() {
  const { selectedProjectId, selectedProject } = useProject();
  const [sections, setSections] = useState<Section[]>([]);
  const [lines, setLines] = useState<BoqLine[]>([]);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!selectedProjectId) return;
    let cancelled = false;
    Promise.all([
      listQsBoqSectionsByProjectId(selectedProjectId, "id, section_code, title, seq"),
      listBoqRequisitionStatusByProjectId(selectedProjectId),
    ]).then(([sRes, lRes]) => {
      if (cancelled) return;
      setSections((sRes.data ?? []) as unknown as Section[]);
      setLines((lRes.data ?? []) as unknown as BoqLine[]);
      setLoadedFor(selectedProjectId);
    });
    return () => { cancelled = true; };
  }, [selectedProjectId]);

  const loading = !!selectedProjectId && loadedFor !== selectedProjectId;

  const term = search.trim().toLowerCase();
  const matches = (l: BoqLine) =>
    !term ||
    (l.item_no ?? "").toLowerCase().includes(term) ||
    (l.item_code ?? "").toLowerCase().includes(term) ||
    (l.description ?? "").toLowerCase().includes(term);

  const groups = [
    ...sections.map((s) => ({ id: s.id, code: s.section_code ?? String(s.seq), title: s.title })),
    ...(lines.some((l) => !l.boq_section_id) ? [{ id: NO_SECTION, code: "—", title: "No section" }] : []),
  ].map((g) => {
    const all = lines.filter((l) => (l.boq_section_id ?? NO_SECTION) === g.id);
    return {
      ...g,
      all,
      shown: all.filter(matches),
      total: all.reduce((sum, l) => sum + Number(l.revised_amount ?? l.total_amount ?? 0), 0),
      committed: all.reduce((sum, l) => sum + Number(l.committed_amount ?? 0), 0),
    };
  });

  const grandTotal = lines.reduce((sum, l) => sum + Number(l.revised_amount ?? l.total_amount ?? 0), 0);
  const grandCommitted = lines.reduce((sum, l) => sum + Number(l.committed_amount ?? 0), 0);

  function toggle(id: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-3 rounded-md border border-border bg-muted/30 px-4 py-3 text-sm">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
        <div className="flex-1">
          The contract BOQ belongs to Quantity Surveying. This page is read-only and shows how much of each line
          has been requested, ordered and delivered. To add or change lines, use QS › BOQ. To buy against a line,
          raise a purchase request from it.
        </div>
        <div className="flex shrink-0 gap-2">
          <Button variant="outline" size="sm" render={<Link href="/dashboard/qs/boq" />} className="gap-1.5">
            Open QS BOQ <ExternalLink className="h-3.5 w-3.5" />
          </Button>
          <Button size="sm" render={<Link href="/dashboard/procurement/pr/new" />}>
            New PR
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        {selectedProject ? (
          <div className="flex items-center gap-2 rounded-md border border-border bg-muted/30 px-3 py-2 text-sm">
            <Building2 className="h-4 w-4 text-muted-foreground" />
            <span className="font-medium">{selectedProject.project_name}</span>
            <span className="font-mono text-xs text-muted-foreground">({selectedProject.project_code})</span>
          </div>
        ) : (
          <div className="flex items-center gap-2 rounded-md border border-border bg-muted/30 px-3 py-2 text-sm text-muted-foreground">
            <Building2 className="h-4 w-4" />
            <span>No project selected</span>
          </div>
        )}
        {selectedProjectId && !loading && (
          <>
            <div className="relative w-56">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input className="pl-9" placeholder="Search items..." value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
            <Badge variant="outline" className="text-sm">BOQ {money(grandTotal)}</Badge>
            <Badge variant="outline" className="text-sm">Ordered {money(grandCommitted)}</Badge>
          </>
        )}
      </div>

      {!selectedProjectId && (
        <div className="flex items-center justify-center py-20 text-muted-foreground">
          Select a project from the top bar to view its Bill of Quantities.
        </div>
      )}

      {loading && (
        <div className="flex items-center justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground" /></div>
      )}

      {selectedProjectId && !loading && lines.length === 0 && (
        <div className="flex items-center justify-center py-20 text-muted-foreground">
          This project has no contract BOQ yet. Quantity Surveying creates it in QS › BOQ.
        </div>
      )}

      {selectedProjectId && !loading && groups.filter((g) => g.all.length > 0).map((g) => {
        const isOpen = expanded.has(g.id) || !!term;
        return (
          <div key={g.id} className="rounded-lg border">
            <button
              type="button"
              className="flex w-full items-center gap-3 border-b bg-muted/30 px-4 py-3 text-left transition-colors hover:bg-muted/50"
              onClick={() => toggle(g.id)}
            >
              <span className="text-muted-foreground">{isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}</span>
              <span className="text-sm font-semibold">{g.code}</span>
              <span className="text-sm">{g.title}</span>
              <span className="ml-auto text-xs text-muted-foreground">
                {g.all.length} items · {money(g.total)} · ordered {money(g.committed)}
              </span>
            </button>

            {isOpen && (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b bg-muted/20 font-mono text-xs font-medium uppercase tracking-[0.09em] text-muted-foreground">
                      <th className="w-20 px-4 py-2 text-left">Item</th>
                      <th className="px-4 py-2 text-left">Description</th>
                      <th className="w-14 px-3 py-2 text-left">Code</th>
                      <th className="w-14 px-3 py-2 text-right">Unit</th>
                      <th className="w-24 px-3 py-2 text-right">Quantity</th>
                      <th className="w-24 px-3 py-2 text-right">Requested</th>
                      <th className="w-24 px-3 py-2 text-right">Ordered</th>
                      <th className="w-24 px-3 py-2 text-right">Delivered</th>
                      <th className="w-24 px-3 py-2 text-right">Remaining</th>
                      <th className="w-28 px-4 py-2 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {g.shown.length === 0 ? (
                      <tr><td colSpan={10} className="py-6 text-center text-xs text-muted-foreground">No matching items in this section.</td></tr>
                    ) : g.shown.map((l) => (
                      <tr key={l.boq_item_id} className="border-b transition-colors last:border-0 hover:bg-muted/20">
                        <td className="px-4 py-2 font-mono text-xs">{l.item_no ?? l.seq}</td>
                        <td className="px-4 py-2">{l.description}</td>
                        <td className="px-3 py-2 font-mono text-xs text-muted-foreground">{l.budget_code_letter ?? "—"}</td>
                        <td className="px-3 py-2 text-right text-muted-foreground">{l.unit}</td>
                        <td className="px-3 py-2 text-right font-medium tabular-nums">{qty(l.revised_quantity ?? l.boq_quantity)}</td>
                        <td className="px-3 py-2 text-right tabular-nums text-muted-foreground">{qty(l.requisitioned_quantity)}</td>
                        <td className="px-3 py-2 text-right tabular-nums text-muted-foreground">{qty(l.ordered_quantity)}</td>
                        <td className="px-3 py-2 text-right tabular-nums text-muted-foreground">{qty(l.delivered_quantity)}</td>
                        <td className="px-3 py-2 text-right font-medium tabular-nums">{qty(l.remaining_quantity)}</td>
                        <td className="px-4 py-2 text-right font-semibold tabular-nums">{money(Number(l.revised_amount ?? l.total_amount ?? 0))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
