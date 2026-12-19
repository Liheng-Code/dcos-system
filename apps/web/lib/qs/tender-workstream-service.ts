// One write path for the tender workstream registers that both the QS tender
// pages and the project workspace's pre-contract sections edit:
//   tender_addenda, tender_sub_quotes, tender_risk_items, qto_document_register.
// Numbering and duplicate rules live here so the two screens cannot drift.
// Other modules reach these through ./public-tender.ts.

import { createClient } from "@/lib/supabase/client";
import { createDocument, updateDocument, type QtoDocument } from "./qto-service";

const db = () => createClient();

type Result<T = null> = { data: T | null; error: string | null };

// ── Pure rules ────────────────────────────────────────────────────────────────

/** Reference numbers compare trimmed and case-insensitively ("ad-01 " = "AD-01"). */
export function normaliseRef(value: string | null | undefined): string {
  return (value ?? "").trim().toUpperCase();
}

/** True when `candidate` already appears in `existing` (normalised). */
export function isDuplicateRef(existing: (string | null | undefined)[], candidate: string): boolean {
  const c = normaliseRef(candidate);
  return c !== "" && existing.some((e) => normaliseRef(e) === c);
}

/**
 * Next number in a tender's register: the highest numeric part already used,
 * plus one, padded to 3 digits. Risks and opportunities share one sequence
 * (R-001, O-002, R-003) so a number never repeats across the two.
 */
export function nextRegisterNo(existing: (string | null | undefined)[], prefix: string): string {
  const max = existing.reduce((m, v) => Math.max(m, parseInt(String(v ?? "").replace(/\D/g, ""), 10) || 0), 0);
  return `${prefix}-${String(max + 1).padStart(3, "0")}`;
}

/** Document register key: one entry per document number and revision. */
export function documentKey(documentNo: string, revision: string | null | undefined): string {
  return `${normaliseRef(documentNo)}|${normaliseRef(revision)}`;
}

// ── tender_addenda ────────────────────────────────────────────────────────────

export interface NewTenderAddendum {
  tender_id: string;
  addendum_no: string;
  title: string;
  description?: string | null;
  issue_date?: string | null;
  attachment_url?: string | null;
}

export async function createTenderAddendum(row: NewTenderAddendum): Promise<Result> {
  const addendumNo = row.addendum_no.trim();
  if (!addendumNo) return { data: null, error: "Addendum No. is required." };
  const { data: existing, error: readError } = await db()
    .from("tender_addenda").select("addendum_no").eq("tender_id", row.tender_id);
  if (readError) return { data: null, error: readError.message };
  if (isDuplicateRef((existing ?? []).map((a) => a.addendum_no), addendumNo)) {
    return { data: null, error: `Addendum ${addendumNo} is already recorded.` };
  }
  const { error } = await db().from("tender_addenda").insert({
    tender_id: row.tender_id,
    addendum_no: addendumNo,
    title: row.title.trim(),
    description: row.description?.trim() || null,
    issue_date: row.issue_date || null,
    attachment_url: row.attachment_url || null,
  });
  return { data: null, error: error?.message ?? null };
}

export async function updateTenderAddendum(id: string, patch: object): Promise<Result> {
  const { error } = await db().from("tender_addenda").update(patch as never).eq("id", id);
  return { data: null, error: error?.message ?? null };
}

// ── tender_sub_quotes ─────────────────────────────────────────────────────────

export interface NewTenderSubQuote {
  tender_id: string;
  company_name: string;
  trade?: string | null;
  quote_type?: string;
  status?: "enquiry_sent" | "received" | "declined";
  quote_amount?: number;
  currency?: string | null;
  enquiry_date?: string | null;
  received_date?: string | null;
  valid_until?: string | null;
  lead_time_days?: number | null;
  availability?: string | null;
  scope_of_work?: string | null;
  is_preferred?: boolean;
}

export async function createTenderSubQuote(row: NewTenderSubQuote): Promise<Result> {
  const company = row.company_name.trim();
  if (!company) return { data: null, error: "Company name is required." };
  const { error } = await db().from("tender_sub_quotes").insert({
    ...row,
    company_name: company,
    trade: row.trade?.trim() || null,
    quote_amount: row.quote_amount ?? 0,
    scope_of_work: row.scope_of_work?.trim() || null,
  } as never);
  return { data: null, error: error?.message ?? null };
}

export async function updateTenderSubQuote(id: string, patch: object): Promise<Result> {
  const { error } = await db().from("tender_sub_quotes").update(patch as never).eq("id", id);
  return { data: null, error: error?.message ?? null };
}

// ── tender_risk_items ─────────────────────────────────────────────────────────

export interface NewTenderRiskItem {
  tender_id: string;
  /** Leave blank to number automatically (R-nnn, or O-nnn for an opportunity). */
  risk_no?: string | null;
  entry_type?: "risk" | "opportunity";
  description: string;
  cause?: string | null;
  // NOT NULL in the database, no default.
  category: string;
  likelihood: string;
  impact: string;
  priced_amount?: number | null;
  programme_impact_days?: number | null;
  mitigation?: string | null;
  owner_id?: string | null;
  owner?: string | null;
}

export async function createTenderRiskItem(row: NewTenderRiskItem): Promise<Result<{ id: string; risk_no: string }>> {
  if (!row.description.trim()) return { data: null, error: "Description is required." };
  const { data: existing, error: readError } = await db()
    .from("tender_risk_items").select("risk_no").eq("tender_id", row.tender_id);
  if (readError) return { data: null, error: readError.message };
  const used = (existing ?? []).map((r) => r.risk_no as string | null);

  let riskNo = row.risk_no?.trim() ?? "";
  if (!riskNo) {
    riskNo = nextRegisterNo(used, row.entry_type === "opportunity" ? "O" : "R");
  } else if (isDuplicateRef(used, riskNo)) {
    return { data: null, error: `Risk ${riskNo} is already in this tender's register.` };
  }

  const { data, error } = await db().from("tender_risk_items").insert({
    ...row,
    risk_no: riskNo,
    description: row.description.trim(),
    priced_amount: row.priced_amount ?? 0,
  } as never).select("id, risk_no").single();
  if (error) return { data: null, error: error.message };
  return { data: data as { id: string; risk_no: string }, error: null };
}

export async function updateTenderRiskItem(id: string, patch: object): Promise<Result> {
  const { error } = await db().from("tender_risk_items").update(patch as never).eq("id", id);
  return { data: null, error: error?.message ?? null };
}

// ── qto_document_register ─────────────────────────────────────────────────────

/** Registers a tender document. One entry per document number and revision; a new revision is a new entry. */
export async function createQtoDocument(
  payload: Partial<QtoDocument> & { tender_id: string; document_no: string; title: string; created_by?: string | null },
): Promise<Result<QtoDocument>> {
  const documentNo = payload.document_no.trim();
  if (!documentNo || !payload.title.trim()) return { data: null, error: "Document no and title are required." };
  const { data: existing, error: readError } = await db()
    .from("qto_document_register").select("document_no, revision").eq("tender_id", payload.tender_id);
  if (readError) return { data: null, error: readError.message };
  const key = documentKey(documentNo, payload.revision);
  if ((existing ?? []).some((d) => documentKey(d.document_no, d.revision) === key)) {
    return { data: null, error: `${documentNo} rev ${payload.revision?.trim() || "—"} is already registered.` };
  }
  return createDocument({ ...payload, document_no: documentNo, title: payload.title.trim() } as Partial<QtoDocument>);
}

export async function updateQtoDocument(id: string, patch: Partial<QtoDocument>): Promise<Result<QtoDocument>> {
  const result = await updateDocument(id, patch);
  if (result.error?.includes("uq_qto_document_register_tender_doc_rev")) {
    return { data: null, error: `${patch.document_no ?? "This document"} rev ${patch.revision || "—"} is already registered.` };
  }
  return result;
}
