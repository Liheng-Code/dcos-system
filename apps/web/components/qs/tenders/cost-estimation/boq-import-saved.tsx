"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  acceptBoqImport, discardBoqImport, listBoqImportLines, listBoqImports, listImportedBoqLines, type BoqImportRow,
} from "@/lib/qs/boq-import/boq-import-service";
import { compareLines, type Change, type Comparison } from "@/lib/qs/boq-import/draft-lines";

const STATE_LABEL: Record<BoqImportRow["state"], string> = { draft: "Draft", accepted: "Accepted", superseded: "Superseded" };
const KIND_LABEL = { added: "Added", removed: "Removed", changed: "Changed" };
const fmt = (n: number | null) =>
  n === null ? "—" : n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const message = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);
export const revisionOf = (r: BoqImportRow) => [r.revision, r.status_code].filter(Boolean).join("-");

/** Line-by-line changes between a BoQ revision and what came before it. */
export function ChangeTable({ changes }: { changes: Change[] }) {
  return (
    <div className="max-h-96 overflow-auto rounded-lg border border-border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Change</TableHead>
            <TableHead>Location</TableHead>
            <TableHead>Library Code</TableHead>
            <TableHead className="text-right">Old qty</TableHead>
            <TableHead className="text-right">New qty</TableHead>
            <TableHead className="text-right">Old rate</TableHead>
            <TableHead className="text-right">New rate</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {changes.map((x, i) => (
            <TableRow key={i}>
              <TableCell>{KIND_LABEL[x.kind]}</TableCell>
              <TableCell className="whitespace-nowrap">{x.location}</TableCell>
              <TableCell className="font-mono text-xs">{x.code}</TableCell>
              <TableCell className="text-right">{fmt(x.oldQuantity)}</TableCell>
              <TableCell className="text-right">{fmt(x.newQuantity)}</TableCell>
              <TableCell className="text-right">{fmt(x.oldRate)}</TableCell>
              <TableCell className="text-right">{fmt(x.newRate)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

interface Review {
  row: BoqImportRow;
  comparison: Comparison;
}

/** Saved BoQ revisions of a tender: compare a draft with the tender BOQ, then accept or delete it. */
export function BoqImportSaved({ tenderId, savedId, onAccepted }: { tenderId: string; savedId: string | null; onAccepted?: () => void }) {
  const [rows, setRows] = useState<BoqImportRow[]>([]);
  const [review, setReview] = useState<Review | null>(null);
  const [busy, setBusy] = useState(false);

  const open = useCallback(async (row: BoqImportRow) => {
    try {
      const [draft, current] = await Promise.all([listBoqImportLines(row.id), listImportedBoqLines(tenderId, row.doc_no)]);
      setReview({ row, comparison: compareLines(draft, current) });
    } catch (e) {
      toast.error(message(e, "Could not compare the BoQ."));
    }
  }, [tenderId]);

  // Reloads after a save; the new draft opens straight away.
  useEffect(() => {
    let live = true;
    listBoqImports(tenderId)
      .then((list) => {
        if (!live) return;
        setRows(list);
        const saved = list.find((r) => r.id === savedId);
        if (saved) void open(saved);
      })
      .catch((e) => toast.error(message(e, "Could not load the saved BoQs.")));
    return () => { live = false; };
  }, [tenderId, savedId, open]);

  async function act(run: () => Promise<string>) {
    setBusy(true);
    try {
      toast.success(await run());
      setReview(null);
      setRows(await listBoqImports(tenderId));
    } catch (e) {
      toast.error(message(e, "That did not work."));
    } finally {
      setBusy(false);
    }
  }

  const accept = (row: BoqImportRow) => act(async () => {
    const n = await acceptBoqImport(row.id);
    const uncoded = n.uncoded ? ` ${n.uncoded} line(s) have no matching budget code.` : "";
    onAccepted?.();
    return `Accepted: ${n.added} added, ${n.updated} updated, ${n.removed} removed.${uncoded}`;
  });
  const discard = (row: BoqImportRow) => act(async () => {
    await discardBoqImport(row.id);
    return "Draft deleted.";
  });

  if (!rows.length) return null;
  const c = review?.comparison;
  const count = (kind: keyof typeof KIND_LABEL) => c?.changes.filter((x) => x.kind === kind).length ?? 0;

  return (
    <div className="flex flex-col gap-3">
      <h3 className="text-sm font-semibold">Saved BoQs</h3>
      <div className="overflow-x-auto rounded-lg border border-border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>BoQ document</TableHead>
              <TableHead>Revision</TableHead>
              <TableHead>Check</TableHead>
              <TableHead className="text-right">Lines</TableHead>
              <TableHead className="text-right">Net total</TableHead>
              <TableHead>State</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="font-mono text-xs">{r.doc_no}</TableCell>
                <TableCell>{revisionOf(r)}</TableCell>
                <TableCell>
                  <span
                    className={
                      r.result === "pass"
                        ? "rounded-full border border-status-ontrack-line bg-status-ontrack-bg px-2 py-0.5 text-xs font-medium text-status-ontrack-fg"
                        : "rounded-full border border-status-atrisk-line bg-status-atrisk-bg px-2 py-0.5 text-xs font-medium text-status-atrisk-fg"
                    }
                  >
                    {r.result === "pass" ? "Pass" : "Blocked"}
                  </span>
                </TableCell>
                <TableCell className="text-right">{r.line_count}</TableCell>
                <TableCell className="text-right">{fmt(Number(r.net_total))}</TableCell>
                <TableCell>{STATE_LABEL[r.state]}</TableCell>
                <TableCell className="text-right">
                  {r.state === "draft" && (
                    <Button size="sm" variant="outline" onClick={() => void open(r)} disabled={busy}>Review</Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {review && c && (
        <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4">
          <p className="font-semibold">{review.row.doc_no} · {revisionOf(review.row)}</p>
          <p className="text-sm">
            Compared with the tender BOQ: {count("added")} added, {count("removed")} removed, {count("changed")} changed,{" "}
            {c.unchanged} unchanged. Total after accepting: {fmt(c.dcosTotal)}
            {c.dcosTotal !== c.excelTotal && ` (Excel: ${fmt(c.excelTotal)}; the tender BOQ keeps 2 decimals)`}.
          </p>
          {c.changes.length > 0 && <ChangeTable changes={c.changes} />}
          {review.row.result === "blocked" && (
            <p className="text-sm text-muted-foreground">This draft is blocked, so it cannot be accepted.</p>
          )}
          <div className="flex gap-2">
            <Button size="sm" onClick={() => void accept(review.row)} disabled={busy || review.row.result !== "pass"}>
              {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Accept into tender BOQ
            </Button>
            <Button size="sm" variant="outline" onClick={() => void discard(review.row)} disabled={busy}>Delete draft</Button>
          </div>
        </div>
      )}
    </div>
  );
}
