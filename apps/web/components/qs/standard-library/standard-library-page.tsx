"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as XLSX from "xlsx";
import { toast } from "sonner";
import { BookMarked, Loader2, Search, Upload } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { parseLibraryWorkbook, type ParsedLibrary } from "@/lib/qs/std-library/parse-library";
import {
  canLoadStdLibrary,
  getLatestStdRevision,
  listStdItems,
  listStdSubElements,
  loadStdLibrary,
  type StdItemRow,
  type StdRevisionRow,
  type StdSubElementRow,
} from "@/lib/qs/std-library/std-library-service";

const STEP = 200;
const SELECT_CLASS = "h-9 rounded-md border border-input bg-background px-2 text-sm";

export default function StandardLibraryPage() {
  const [items, setItems] = useState<StdItemRow[]>([]);
  const [subElements, setSubElements] = useState<StdSubElementRow[]>([]);
  const [revision, setRevision] = useState<StdRevisionRow | null>(null);
  const [canLoad, setCanLoad] = useState(false);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [discipline, setDiscipline] = useState("all");
  const [status, setStatus] = useState("all");
  const [shown, setShown] = useState(STEP);
  const [openCode, setOpenCode] = useState<string | null>(null);

  const fileInput = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<ParsedLibrary | null>(null);
  const [saving, setSaving] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [rows, subs, latest, allowed] = await Promise.all([
        listStdItems(),
        listStdSubElements(),
        getLatestStdRevision(),
        canLoadStdLibrary(),
      ]);
      setItems(rows);
      setSubElements(subs);
      setRevision(latest);
      setCanLoad(allowed);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : "Could not read the library.");
    } finally {
      setLoading(false);
    }
  }, []);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void refresh(); }, [refresh]);

  const subByCode = useMemo(() => new Map(subElements.map((s) => [s.code, s])), [subElements]);
  const disciplines = useMemo(() => [...new Set(items.map((i) => i.discipline))].sort(), [items]);

  const filtered = useMemo(() => {
    const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return items.filter((i) => {
      if (discipline !== "all" && i.discipline !== discipline) return false;
      if (status !== "all" && i.status !== status) return false;
      if (!words.length) return true;
      const hay = `${i.code} ${i.description} ${i.sub_section_name ?? ""} ${i.sub_element_name ?? ""}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    });
  }, [items, search, discipline, status]);

  async function pickFile(file: File | undefined) {
    if (!file) return;
    try {
      const workbook = XLSX.read(await file.arrayBuffer());
      setPending(parseLibraryWorkbook(workbook, file.name));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not read the Excel file.");
    } finally {
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  async function confirmLoad() {
    if (!pending || pending.problems.length) return;
    setSaving(true);
    try {
      const r = await loadStdLibrary(pending.payload);
      toast.success(`Library ${r.revision} loaded: ${r.items_added} added, ${r.items_changed} changed.`);
      setPending(null);
      await refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "The library was not loaded.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
            <BookMarked className="h-5 w-5 text-muted-foreground" /> Standard Library
          </h1>
          <p className="text-sm text-muted-foreground">
            {revision
              ? `Revision ${revision.revision} · ${revision.item_count} items, ${revision.unit_count} units, ${revision.sub_element_count} sub elements · loaded ${new Date(revision.loaded_at).toLocaleString()}`
              : "No library loaded yet."}
            {" "}Read-only copy of the Excel master.
          </p>
        </div>
        {canLoad && (
          <>
            <input
              ref={fileInput}
              type="file"
              accept=".xlsx"
              className="hidden"
              onChange={(e) => void pickFile(e.target.files?.[0])}
            />
            <Button size="sm" onClick={() => fileInput.current?.click()}>
              <Upload className="h-3.5 w-3.5" /> Upload library file
            </Button>
          </>
        )}
      </div>

      {pending && (
        <div className="rounded-lg border border-border bg-card p-4 text-sm">
          <p className="font-medium">
            {pending.payload.file_name}: revision {pending.payload.revision} · {pending.payload.items.length} items,{" "}
            {pending.payload.units.length} units, {pending.payload.sub_elements.length} sub elements
          </p>
          {pending.problems.length > 0 && (
            <div className="mt-2">
              <p className="text-destructive">
                {pending.problems.length} problem(s). Fix the Excel file and upload it again.
              </p>
              <ul className="mt-1 max-h-40 list-disc overflow-auto pl-5 text-muted-foreground">
                {pending.problems.slice(0, 50).map((p) => <li key={p}>{p}</li>)}
              </ul>
            </div>
          )}
          <div className="mt-3 flex gap-2">
            <Button size="sm" onClick={() => void confirmLoad()} disabled={saving || pending.problems.length > 0}>
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Load into DCOS
            </Button>
            <Button size="sm" variant="outline" onClick={() => setPending(null)} disabled={saving}>Cancel</Button>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => { setSearch(e.target.value); setShown(STEP); }}
            placeholder="Search code, description or element…"
            className="pl-8"
          />
        </div>
        <select aria-label="Discipline" className={SELECT_CLASS} value={discipline}
          onChange={(e) => { setDiscipline(e.target.value); setShown(STEP); }}>
          <option value="all">All disciplines</option>
          {disciplines.map((d) => <option key={d} value={d}>{d}</option>)}
        </select>
        <select aria-label="Status" className={SELECT_CLASS} value={status}
          onChange={(e) => { setStatus(e.target.value); setShown(STEP); }}>
          <option value="all">All statuses</option>
          <option value="Approved">Approved</option>
          <option value="Draft">Draft</option>
          <option value="Obsolete">Obsolete</option>
        </select>
        <span className="text-sm text-muted-foreground">{filtered.length} of {items.length}</span>
      </div>

      {errorMsg && <p className="text-sm text-destructive">{errorMsg}</p>}

      {loading ? (
        <Skeleton className="h-64 w-full" />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Library Code</TableHead>
                <TableHead>Description</TableHead>
                <TableHead>Unit</TableHead>
                <TableHead>Sub section</TableHead>
                <TableHead>Sub element</TableHead>
                <TableHead>Budget</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.slice(0, shown).map((i) => {
                const rule = openCode === i.code ? subByCode.get(i.sub_element_code) : undefined;
                return (
                  <Fragment key={i.code}>
                    <TableRow className="cursor-pointer" onClick={() => setOpenCode(openCode === i.code ? null : i.code)}>
                      <TableCell className="whitespace-nowrap font-mono text-xs">
                        <button type="button" aria-expanded={openCode === i.code}>{i.code}</button>
                      </TableCell>
                      <TableCell>{i.description}</TableCell>
                      <TableCell>{i.unit}</TableCell>
                      <TableCell className="text-muted-foreground">{i.sub_section_name}</TableCell>
                      <TableCell className="text-muted-foreground">{i.sub_element_name}</TableCell>
                      <TableCell className="text-muted-foreground">{i.budget_package}</TableCell>
                      <TableCell>
                        <Badge variant={i.status === "Approved" ? "secondary" : "outline"}>{i.status}</Badge>
                      </TableCell>
                    </TableRow>
                    {openCode === i.code && (
                      <TableRow>
                        <TableCell colSpan={7} className="bg-muted/40 text-sm">
                          <p><span className="font-medium">Measurement:</span> {rule?.measurement_rule ?? "—"}</p>
                          <p><span className="font-medium">Included in rate:</span> {rule?.included ?? "—"}</p>
                          <p><span className="font-medium">Measured separately:</span> {rule?.excluded ?? "—"}</p>
                          <p><span className="font-medium">RFQ package:</span> {i.rfq_package ?? "—"} · added {i.rev_added ?? "—"}</p>
                          {i.notes && <p><span className="font-medium">Notes:</span> {i.notes}</p>}
                          {!i.in_latest && <p className="text-destructive">Not in the latest library file.</p>}
                        </TableCell>
                      </TableRow>
                    )}
                  </Fragment>
                );
              })}
              {filtered.length === 0 && (
                <TableRow>
                  <TableCell colSpan={7} className="py-10 text-center text-muted-foreground">
                    {items.length ? "No item matches." : "The library is empty."}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      )}

      {filtered.length > shown && (
        <Button variant="outline" size="sm" className="self-center" onClick={() => setShown(shown + STEP)}>
          Show more ({filtered.length - shown} left)
        </Button>
      )}
    </div>
  );
}
