"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  listBoqImportLines, listBoqImports, listPeopleNames, type BoqImportRow,
} from "@/lib/qs/boq-import/boq-import-service";
import { asCurrentLines, compareLines, type Comparison } from "@/lib/qs/boq-import/draft-lines";
import { ChangeTable, revisionOf } from "./boq-import-saved";

const STATE = {
  accepted: { label: "In the BOQ now", cls: "border-status-ontrack-line bg-status-ontrack-bg text-status-ontrack-fg" },
  superseded: { label: "Replaced", cls: "border-border bg-muted text-muted-foreground" },
  draft: { label: "Draft, not accepted", cls: "border-status-atrisk-line bg-status-atrisk-bg text-status-atrisk-fg" },
};
const money = (n: number) => n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

interface Doc {
  docNo: string;
  /** Newest first. */
  revisions: BoqImportRow[];
}

/** Revisions that went into the BOQ, oldest first; each is compared with the one before it. */
const inBoqOrder = (doc: Doc) =>
  doc.revisions.filter((r) => r.state !== "draft").sort((a, b) => (a.accepted_at ?? "").localeCompare(b.accepted_at ?? ""));

function groupByDoc(rows: BoqImportRow[]): Doc[] {
  const docs = new Map<string, BoqImportRow[]>();
  for (const r of rows) docs.set(r.doc_no, [...(docs.get(r.doc_no) ?? []), r]);
  return [...docs].map(([docNo, revisions]) => ({ docNo, revisions })).sort((a, b) => a.docNo.localeCompare(b.docNo));
}

export function BoqRevisionsDialog({ tenderId, open, onOpenChange, onOpenImport }: {
  tenderId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Drafts are reviewed and accepted in the import dialog. */
  onOpenImport: () => void;
}) {
  const [docs, setDocs] = useState<Doc[] | null>(null);
  const [names, setNames] = useState<Map<string, string>>(new Map());
  const [shown, setShown] = useState<{ id: string; comparison: Comparison | null } | null>(null);

  useEffect(() => {
    if (!open) return;
    let live = true;
    (async () => {
      const rows = await listBoqImports(tenderId);
      const people = await listPeopleNames(rows.flatMap((r) => [r.saved_by, r.accepted_by]).filter((x): x is string => !!x));
      if (!live) return;
      setDocs(groupByDoc(rows));
      setNames(people);
    })().catch((e) => toast.error(e instanceof Error ? e.message : "Could not load the revisions."));
    return () => { live = false; };
  }, [open, tenderId]);

  async function showChanges(doc: Doc, row: BoqImportRow) {
    if (shown?.id === row.id) { setShown(null); return; }
    setShown({ id: row.id, comparison: null });
    try {
      const order = inBoqOrder(doc);
      const previous = order[order.findIndex((r) => r.id === row.id) - 1];
      const [lines, before] = await Promise.all([
        listBoqImportLines(row.id),
        previous ? listBoqImportLines(previous.id) : Promise.resolve([]),
      ]);
      setShown({ id: row.id, comparison: compareLines(lines, asCurrentLines(before)) });
    } catch (e) {
      setShown(null);
      toast.error(e instanceof Error ? e.message : "Could not compare the revisions.");
    }
  }

  const person = (id: string | null) => (id && names.get(id)) || "someone";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>BoQ revisions</DialogTitle>
          <DialogDescription>
            Every CMED BoQ file saved for this tender, newest first. Only one revision of each document is in the BOQ at a time.
          </DialogDescription>
        </DialogHeader>

        {!docs ? (
          <div className="flex justify-center py-8"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
        ) : docs.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            No BoQ files yet. Use Add lines › CMED BoQ file to import one.
          </p>
        ) : (
          docs.map((doc) => {
            const order = inBoqOrder(doc);
            return (
              <section key={doc.docNo} className="flex flex-col gap-2">
                <h3 className="font-mono text-sm font-semibold">{doc.docNo}</h3>
                <ol className="flex flex-col divide-y divide-border rounded-lg border border-border">
                  {doc.revisions.map((r) => {
                    const state = STATE[r.state];
                    const isFirst = order[0]?.id === r.id;
                    const c = shown?.id === r.id ? shown.comparison : undefined;
                    const n = (kind: string) => c?.changes.filter((x) => x.kind === kind).length ?? 0;
                    return (
                      <li key={r.id} className="flex flex-col gap-2 px-3 py-2.5">
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                          <span className="font-semibold">{revisionOf(r)}</span>
                          <span className={`rounded-full border px-2 py-0.5 text-xs font-medium ${state.cls}`}>{state.label}</span>
                          <span className="text-muted-foreground">{r.line_count} lines · ${money(Number(r.net_total))}</span>
                          <span className="ml-auto">
                            {r.state === "draft" ? (
                              <Button size="sm" variant="outline" onClick={onOpenImport}>Review in import</Button>
                            ) : (
                              <Button size="sm" variant="outline" onClick={() => void showChanges(doc, r)}>
                                {shown?.id === r.id ? "Hide changes" : isFirst ? "Show lines" : "Show changes"}
                              </Button>
                            )}
                          </span>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {r.file_name} · saved {when(r.saved_at)} by {person(r.saved_by)}
                          {r.accepted_at && <> · accepted {when(r.accepted_at)} by {person(r.accepted_by)}</>}
                        </p>
                        {shown?.id === r.id && (
                          c === null ? (
                            <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                          ) : c && (
                            <>
                              <p className="text-sm">
                                {isFirst
                                  ? `First revision: ${n("added")} lines added.`
                                  : `Compared with the revision before: ${n("added")} added, ${n("changed")} changed, ${n("removed")} removed, ${c.unchanged} unchanged.`}
                              </p>
                              {c.changes.length > 0 && <ChangeTable changes={c.changes} />}
                            </>
                          )
                        )}
                      </li>
                    );
                  })}
                </ol>
              </section>
            );
          })
        )}
      </DialogContent>
    </Dialog>
  );
}
