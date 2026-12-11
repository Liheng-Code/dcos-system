"use client";

import { useState } from "react";
import { Bookmark, BookmarkPlus, Check, ChevronDown, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { useSavedState } from "./use-saved-view";

/** Everything a named view brings back. Filters hold line values (levels, codes), so a view made on one
 *  tender can filter out every line of another; the BOQ then offers Clear. */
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

/** Saved BOQ views for this person, in this browser: save the current one under a name, pick one to go back to it. */
export function BoqNamedViews({ current, onApply }: { current: BoqViewSnapshot; onApply: (s: BoqViewSnapshot) => void }) {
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
        <DropdownMenuTrigger render={<Button size="sm" variant="outline" aria-label="Saved views" />}>
          <Bookmark className="mr-1 h-3.5 w-3.5" />
          <span className="max-w-[10rem] truncate">{active ? active.name : "Views"}</span>
          <ChevronDown className="ml-1 h-3.5 w-3.5" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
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
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => { setName(active?.name ?? ""); setNaming(true); }}>
            <BookmarkPlus /> Save current view…
          </DropdownMenuItem>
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
              Keeps the view, Simple or Pricing, the columns and the filters. Only you see it, in this browser.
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
