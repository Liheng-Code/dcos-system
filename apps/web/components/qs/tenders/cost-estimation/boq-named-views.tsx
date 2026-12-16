"use client";

import { useState } from "react";
import { BookmarkPlus, Check, ChevronDown, Columns3, Eye, RotateCcw, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { useSavedState } from "./use-saved-view";
import type { ColumnPreset } from "./boq-columns";

/** Everything a named view brings back. `view` is the grouping or "matrix" (older views hold main / detail / flat,
 *  converted on apply). Filters hold line values (levels, codes), so a view made on one tender can filter out every
 *  line of another; the BOQ then offers Clear. */
export interface BoqViewSnapshot {
  view: string;
  detailMode: string;
  columns: string[];
  columnOrder: string[];
  filters: Record<string, string>;
}

export interface NamedView {
  name: string;
  snapshot: BoqViewSnapshot;
}

const isRecordOfStrings = (v: unknown): v is Record<string, string> =>
  !!v && typeof v === "object" && Object.values(v).every((x) => typeof x === "string");
const isSnapshot = (v: unknown): v is BoqViewSnapshot => {
  const s = v as BoqViewSnapshot;
  return !!s && typeof s.view === "string" && typeof s.detailMode === "string"
    && Array.isArray(s.columns) && Array.isArray(s.columnOrder) && isRecordOfStrings(s.filters);
};
const isNamedViews = (v: unknown): v is NamedView[] =>
  Array.isArray(v) && v.every((x) => typeof x?.name === "string" && isSnapshot(x?.snapshot));

const same = (a: BoqViewSnapshot, b: BoqViewSnapshot) => JSON.stringify(a) === JSON.stringify(b);

interface Props {
  current: BoqViewSnapshot;
  onApply: (s: BoqViewSnapshot) => void;
  /** Which column set is showing; "custom" after Choose columns. */
  preset: ColumnPreset | "custom";
  onPreset: (p: ColumnPreset) => void;
  onChooseColumns: () => void;
  onReset: () => void;
}

/** One View menu: the column set, this person's saved views (in this browser), and reset. */
export function BoqViewMenu({ current, onApply, preset, onPreset, onChooseColumns, onReset }: Props) {
  const [views, setViews] = useSavedState<NamedView[]>("boq.namedViews", [], isNamedViews);
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const active = views.find((v) => same(v.snapshot, current));
  const trimmed = name.trim();
  const replacing = views.some((v) => v.name.toLowerCase() === trimmed.toLowerCase());

  function save() {
    if (!trimmed) return;
    setViews((prev) => [...prev.filter((v) => v.name.toLowerCase() !== trimmed.toLowerCase()), { name: trimmed, snapshot: current }]
      .sort((a, b) => a.name.localeCompare(b.name)));
    toast.success(`View "${trimmed}" saved`);
    setNaming(false);
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button size="sm" variant="outline" aria-label="View" />}>
          <Eye className="mr-1 h-3.5 w-3.5" />
          <span className="text-muted-foreground">View:</span>
          <span className="ml-1 max-w-[9rem] truncate">{active ? active.name : preset === "pricing" ? "Pricing" : preset === "simple" ? "Simple" : "Custom"}</span>
          <ChevronDown className="ml-1 h-3.5 w-3.5" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
          <DropdownMenuGroup>
            <DropdownMenuLabel>Columns</DropdownMenuLabel>
            <DropdownMenuRadioGroup value={preset} onValueChange={(v) => { if (v === "simple" || v === "pricing") onPreset(v); }}>
              <DropdownMenuRadioItem value="simple" closeOnClick>Simple <span className="ml-auto text-[11px] text-muted-foreground">qty, rate, amount</span></DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="pricing" closeOnClick>Pricing <span className="ml-auto text-[11px] text-muted-foreground">net, margin, rate</span></DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
            <DropdownMenuItem onClick={onChooseColumns}>
              <Columns3 /> Choose columns…
              {preset === "custom" && <span className="ml-auto text-[11px] text-muted-foreground">custom</span>}
            </DropdownMenuItem>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuLabel>My saved views</DropdownMenuLabel>
            {views.length === 0 && <p className="px-2 py-1.5 text-xs text-muted-foreground">None yet. Set up the view, then save it.</p>}
            {views.map((v) => (
              <DropdownMenuItem key={v.name} onClick={() => onApply(v.snapshot)} className="group">
                {active?.name === v.name ? <Check /> : <span className="w-4" />}
                <span className="flex-1 truncate">{v.name}</span>
                <button
                  type="button"
                  aria-label={`Delete view ${v.name}`}
                  title="Delete this view"
                  onClick={(e) => { e.stopPropagation(); setViews((prev) => prev.filter((x) => x.name !== v.name)); }}
                  className="rounded p-0.5 text-muted-foreground opacity-60 hover:bg-muted hover:text-status-blocked-fg group-hover:opacity-100"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </DropdownMenuItem>
            ))}
            <DropdownMenuItem onClick={() => { setName(active?.name ?? ""); setNaming(true); }}>
              <BookmarkPlus /> Save current view…
            </DropdownMenuItem>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={onReset}><RotateCcw /> Reset view</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={naming} onOpenChange={setNaming}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Save current view</DialogTitle>
          </DialogHeader>
          <form onSubmit={(e) => { e.preventDefault(); save(); }} className="flex flex-col gap-2">
            <label htmlFor="view-name" className="text-sm font-medium">Name</label>
            <Input id="view-name" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Pricing review, Level 1 only" maxLength={40} />
            <p className="text-xs text-muted-foreground">
              Keeps the grouping, the columns and the filters. Only you see it, in this browser.
              {replacing && " A view with this name will be replaced."}
            </p>
            <DialogFooter>
              <Button type="button" variant="outline" size="sm" onClick={() => setNaming(false)}>Cancel</Button>
              <Button type="submit" size="sm" disabled={!trimmed}>{replacing ? "Replace" : "Save"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
