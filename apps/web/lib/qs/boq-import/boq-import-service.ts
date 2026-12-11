// Saved BoQ revisions (qs_boq_imports). Writes go through the database functions, which check permissions.
import { createClient } from "@/lib/supabase/client";
import type { ImportCheck } from "./check-import";
import type { CurrentLine, DraftLine } from "./draft-lines";
import type { TemplateInfo } from "./read-templates";

export interface BoqImportRow {
  id: string;
  doc_no: string;
  revision: string;
  status_code: string;
  file_name: string;
  result: "pass" | "blocked";
  line_count: number;
  net_total: number;
  state: "draft" | "accepted" | "superseded";
  saved_at: string;
  saved_by: string | null;
  accepted_at: string | null;
  accepted_by: string | null;
}

/** uncoded: lines whose Budget Package has no budget code in DCOS. */
export interface AcceptResult {
  added: number;
  updated: number;
  removed: number;
  uncoded: number;
}

const PAGE = 1000;

/** PostgREST returns at most 1000 rows per request. */
async function allRows<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>) {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < PAGE) return out;
  }
}

export async function listBoqImports(tenderId: string): Promise<BoqImportRow[]> {
  const { data, error } = await createClient()
    .from("qs_boq_imports")
    .select("id, doc_no, revision, status_code, file_name, result, line_count, net_total, state, saved_at, saved_by, accepted_at, accepted_by")
    .eq("tender_id", tenderId)
    .order("saved_at", { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as BoqImportRow[];
}

/** Display names for the people who saved or accepted revisions; unknown ids are left out. */
export async function listPeopleNames(ids: string[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids)];
  if (!unique.length) return new Map();
  const { data, error } = await createClient().from("profiles").select("id, full_name").in("id", unique);
  if (error) throw new Error(error.message);
  return new Map((data ?? []).filter((p) => p.full_name).map((p) => [p.id as string, p.full_name as string]));
}

export function listBoqImportLines(importId: string): Promise<DraftLine[]> {
  const db = createClient();
  return allRows<DraftLine>((from, to) =>
    db.from("qs_boq_import_lines").select("*").eq("import_id", importId).order("excel_row").range(from, to));
}

/** The tender BOQ lines that came from this BoQ document. */
export async function listImportedBoqLines(tenderId: string, docNo: string): Promise<CurrentLine[]> {
  const db = createClient();
  const rows = await allRows<CurrentLine>((from, to) =>
    db.from("tender_boq_items")
      .select("qs_line_key, qs_std_code, building_code, level, element_id, quantity, unit_rate, qs_boq_imports!inner(doc_no)")
      .eq("tender_id", tenderId)
      .eq("qs_boq_imports.doc_no", docNo)
      .order("id")
      .range(from, to));
  return rows.map((r) => ({ ...r, quantity: Number(r.quantity), unit_rate: Number(r.unit_rate) }));
}

export async function saveBoqDraft(tenderId: string, fileName: string, info: TemplateInfo, check: ImportCheck, lines: DraftLine[]) {
  const { data, error } = await createClient().rpc("qs_boq_import_save", {
    p_payload: {
      tender_id: tenderId,
      doc_no: info.docNo,
      discipline: info.discipline,
      revision: info.revision,
      status_code: info.status,
      file_name: fileName,
      library_revision: info.libraryRevision,
      result: check.result,
      findings: check.findings,
      lines,
    },
  });
  if (error) throw new Error(error.message);
  return data as string;
}

export async function acceptBoqImport(importId: string): Promise<AcceptResult> {
  const { data, error } = await createClient().rpc("qs_boq_import_accept", { p_import_id: importId });
  if (error) throw new Error(error.message);
  return data as AcceptResult;
}

export async function discardBoqImport(importId: string) {
  const { error } = await createClient().rpc("qs_boq_import_discard", { p_import_id: importId });
  if (error) throw new Error(error.message);
}
