"use client";

import { useState } from "react";
import * as XLSX from "xlsx";
import { toast } from "sonner";
import { CheckCircle2, FileSpreadsheet, Loader2, OctagonAlert, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { BoqImportSaved } from "./boq-import-saved";
import { saveBoqDraft } from "@/lib/qs/boq-import/boq-import-service";
import { checkImport, type ImportCheck, type Level, type LibraryRef } from "@/lib/qs/boq-import/check-import";
import { toDraftLines, type DraftLine } from "@/lib/qs/boq-import/draft-lines";
import { readBoqWorkbook, type ReadProblem, type TemplateInfo } from "@/lib/qs/boq-import/read-templates";
import { getLatestStdRevision, listStdItems, listStdUnits } from "@/lib/qs/std-library/std-library-service";

const RESULT = {
  pass: { label: "Pass", note: "No errors or blockers.", icon: CheckCircle2, tone: "text-status-ontrack-fg", card: "border-status-ontrack-line bg-status-ontrack-bg" },
  blocked: { label: "Blocked", note: "The file is readable, but cannot be approved until the blockers are resolved.", icon: TriangleAlert, tone: "text-status-atrisk-fg", card: "border-status-atrisk-line bg-status-atrisk-bg" },
  rejected: { label: "Rejected", note: "Fix the errors in Excel, save, and upload again.", icon: OctagonAlert, tone: "text-destructive", card: "border-destructive/60 bg-destructive/10" },
};
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const LEVEL_LABEL: Record<Level, string> = { error: "Error", blocker: "Blocker", warning: "Warning" };
const LEVEL_ORDER: Record<Level, number> = { error: 0, blocker: 1, warning: 2 };

interface Checked {
  check: ImportCheck;
  info: TemplateInfo;
  lines: DraftLine[];
  fileName: string;
}

async function loadLibrary(): Promise<LibraryRef> {
  const [revision, items, units] = await Promise.all([getLatestStdRevision(), listStdItems(), listStdUnits()]);
  if (!revision || !items.length) throw new Error("The Standard Library is empty. Load it first (Cost & Rate Library).");
  return {
    revision: revision.revision,
    items: new Map(items.map((i) => [i.code, i])),
    units: new Map(units.map((u) => [u.unit, u.decimals])),
  };
}

function FilePick({ label, file, onPick }: { label: string; file: File | null; onPick: (f: File | null) => void }) {
  return (
    <label className="flex flex-col gap-1 text-sm">
      <span className="font-medium">{label}</span>
      <input
        type="file"
        accept=".xlsx"
        aria-label={label}
        onChange={(e) => onPick(e.target.files?.[0] ?? null)}
        className="rounded-md border border-input bg-background px-2 py-1.5 text-sm file:mr-3 file:rounded file:border-0 file:bg-muted file:px-2 file:py-1 file:text-foreground"
      />
      <span className="text-xs text-muted-foreground">{file ? file.name : "No file chosen"}</span>
    </label>
  );
}

/** onAccepted runs after a revision is accepted into the tender BOQ, so the BOQ can reload. */
export function BoqImportTab({ tenderId, onAccepted }: { tenderId: string; onAccepted?: () => void }) {
  const [saving, setSaving] = useState(false);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [boqFile, setBoqFile] = useState<File | null>(null);
  // Bumped by Cancel so the file box is emptied too.
  const [pickerKey, setPickerKey] = useState(0);
  const [checking, setChecking] = useState(false);
  const [checked, setChecked] = useState<Checked | null>(null);

  // A result belongs to the file that produced it.
  const pick = (f: File | null) => {
    setBoqFile(f);
    setChecked(null);
  };

  // Drops the chosen file and its check result; nothing has been saved yet.
  function cancel() {
    setBoqFile(null);
    setChecked(null);
    setPickerKey((k) => k + 1);
  }

  async function run() {
    if (!boqFile) return;
    setChecking(true);
    setChecked(null);
    try {
      const [library, bytes] = await Promise.all([loadLibrary(), boqFile.arrayBuffer()]);
      const problems: ReadProblem[] = [];
      const boq = readBoqWorkbook(XLSX.read(bytes), problems);
      setChecked({ check: checkImport(boq, library, problems), info: boq.info, lines: toDraftLines(boq), fileName: boqFile.name });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not check the file.");
    } finally {
      setChecking(false);
    }
  }

  async function save() {
    if (!checked) return;
    setSaving(true);
    try {
      setSavedId(await saveBoqDraft(tenderId, checked.fileName, checked.info, checked.check, checked.lines));
      toast.success("Saved as draft. Review it below.");
      setChecked(null);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save the draft.");
    } finally {
      setSaving(false);
    }
  }

  const result = checked ? RESULT[checked.check.result] : null;
  const findings = checked
    ? [...checked.check.findings].sort((a, b) => LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level] || a.rule.localeCompare(b.rule))
    : [];
  const count = (level: Level) => findings.filter((f) => f.level === level).length;

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        Upload the filled CMED BoQ template (saved in Excel). Check it, save it as a draft, then accept it into the
        tender BOQ. Check the take-off (QTO) locally before sending the BoQ.
      </p>
      <div className="max-w-xl">
        <FilePick key={pickerKey} label="BoQ file" file={boqFile} onPick={pick} />
      </div>
      <div className="flex gap-2">
        <Button size="sm" onClick={() => void run()} disabled={!boqFile || checking}>
          {checking ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileSpreadsheet className="h-3.5 w-3.5" />}
          Check file
        </Button>
        {boqFile && !checked && (
          <Button size="sm" variant="outline" onClick={cancel} disabled={checking}>Cancel</Button>
        )}
      </div>

      {checked && result && (
        <>
          <div className={cn("rounded-lg border-2 p-4", result.card)}>
            <p className={cn("flex items-center gap-2 text-lg font-semibold", result.tone)}>
              <result.icon className="h-5 w-5" /> {result.label}
            </p>
            <p className="text-sm text-muted-foreground">{result.note}</p>
            <p className="mt-2 text-sm">
              {checked.info.projectCode} · {checked.info.discipline} · {checked.info.revision}-{checked.info.status} ·{" "}
              {checked.check.lines} BoQ lines · net total{" "}
              {checked.check.netTotal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ·{" "}
              {plural(count("error"), "error")}, {plural(count("blocker"), "blocker")}, {plural(count("warning"), "warning")}
            </p>
            <div className="mt-3 flex gap-2">
              {checked.check.result !== "rejected" && (
                <Button size="sm" onClick={() => void save()} disabled={saving}>
                  {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Save as draft
                </Button>
              )}
              <Button size="sm" variant="outline" onClick={cancel} disabled={saving}>Cancel</Button>
            </div>
          </div>

          {findings.length > 0 && (
            <div className="overflow-x-auto rounded-lg border border-border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Rule</TableHead>
                    <TableHead>Level</TableHead>
                    <TableHead>Excel row</TableHead>
                    <TableHead>Problem</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {findings.map((f, i) => (
                    <TableRow key={i}>
                      <TableCell className="font-mono text-xs">{f.rule}</TableCell>
                      <TableCell>{LEVEL_LABEL[f.level]}</TableCell>
                      <TableCell>{f.row ?? "—"}</TableCell>
                      <TableCell>{f.message}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </>
      )}

      <BoqImportSaved tenderId={tenderId} savedId={savedId} onAccepted={onAccepted} />
    </div>
  );
}
