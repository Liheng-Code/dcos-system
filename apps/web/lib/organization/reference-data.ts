// WP2 company reference data: list keys, labels, grouping and a numbering preview.
// Pure functions only (no database access), so they can be unit tested.
// numberingFormat() mirrors public.numbering_format() in
// supabase/migrations/20261205102512_core_company_reference_data.sql. Keep the two in step.

import { z } from "zod";

export const REFERENCE_LIST_KEYS = [
  "company_folder",
  "department_subfolder",
  "project_section",
  "document_area",
  "document_type",
  "document_status",
] as const;

export type ReferenceListKey = (typeof REFERENCE_LIST_KEYS)[number];

export const REFERENCE_LIST_LABELS: Record<ReferenceListKey, { title: string; hint: string }> = {
  company_folder: { title: "Company folders", hint: "OPC-MGT-STD-001 Table 1" },
  department_subfolder: { title: "Department subfolders", hint: "OPC-MGT-STD-001 Table 2" },
  project_section: { title: "Project sections", hint: "Project folder template, one folder per DCOS-YYYY-NNN" },
  document_area: { title: "Document areas", hint: "Area part of a document code" },
  document_type: { title: "Document types", hint: "Type part of a document code" },
  document_status: { title: "Document statuses", hint: "OPC-MGT-STD-001 Table 5" },
};

export interface ReferenceListRow {
  id: string;
  list_key: ReferenceListKey;
  code: string;
  label: string;
  description: string | null;
  sort_order: number;
  module_key: string | null;
  department_code: string | null;
  is_active: boolean;
}

export const NUMBERING_ENTITIES = [
  "project",
  "employee",
  "client",
  "company_document",
  "project_document",
] as const;

export type NumberingEntity = (typeof NUMBERING_ENTITIES)[number];

export const NUMBERING_ENTITY_LABELS: Record<NumberingEntity, string> = {
  project: "Project ID",
  employee: "Employee number",
  client: "Client code",
  company_document: "Company document code",
  project_document: "Project document code",
};

export interface NumberingRuleRow {
  id: string;
  entity: NumberingEntity;
  pattern: string;
  reset: "yearly" | "never";
  start_value: number;
  description: string | null;
  is_active: boolean;
}

export interface CompanyPrefixes {
  document_prefix: string | null;
  project_code_prefix: string;
}

/** Group rows by list, in the list order above, each sorted by sort_order then code. */
export function groupReferenceLists(rows: ReferenceListRow[]): Record<ReferenceListKey, ReferenceListRow[]> {
  const out = Object.fromEntries(REFERENCE_LIST_KEYS.map((k) => [k, [] as ReferenceListRow[]])) as Record<
    ReferenceListKey,
    ReferenceListRow[]
  >;
  for (const row of rows) {
    if (out[row.list_key]) out[row.list_key].push(row);
  }
  for (const key of REFERENCE_LIST_KEYS) {
    out[key].sort((a, b) => a.sort_order - b.sort_order || a.code.localeCompare(b.code));
  }
  return out;
}

/**
 * Format a numbering pattern without issuing a number.
 * {YYYY} is the year, {N...} the running number padded to the number of Ns (it grows past the padding),
 * and any other {TOKEN} is taken from scope (keys are case-insensitive, values are upper-cased).
 * Throws when the pattern has no {N} run or a token has no value, like the database function.
 */
export function numberingFormat(pattern: string, year: number, value: number, scope: Record<string, string> = {}): string {
  const run = /\{(N+)\}/.exec(pattern)?.[1];
  if (!run) throw new Error(`numbering pattern ${pattern} has no {N} run`);
  let out = pattern.split("{YYYY}").join(String(year).padStart(4, "0"));
  out = out.split(`{${run}}`).join(String(value).padStart(run.length, "0"));
  for (const [key, val] of Object.entries(scope)) {
    out = out.split(`{${key.toUpperCase()}}`).join(val.toUpperCase());
  }
  const missing = /\{[A-Z]+\}/.exec(out);
  if (missing) throw new Error(`numbering pattern ${pattern} needs a value for ${missing[0]}`);
  return out;
}

/** The scope a rule takes from the company, as numbering_next() does. */
export function companyScope(entity: NumberingEntity, company: CompanyPrefixes): Record<string, string> {
  if (entity === "project") return { prefix: company.project_code_prefix };
  return company.document_prefix ? { prefix: company.document_prefix } : {};
}

/** Example value for each rule, with sample area QS and type RPT for document codes. */
export function numberingExample(rule: Pick<NumberingRuleRow, "entity" | "pattern" | "start_value">, company: CompanyPrefixes, year: number): string {
  const scope: Record<string, string> = { ...companyScope(rule.entity, company) };
  if (rule.entity === "company_document" || rule.entity === "project_document") {
    scope.area = "QS";
    scope.type = "RPT";
  }
  if (rule.entity === "project_document") {
    scope.project = numberingFormat("{PREFIX}-{YYYY}-{NNN}", year, 1, { prefix: company.project_code_prefix });
  }
  try {
    return numberingFormat(rule.pattern, year, rule.start_value, scope);
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

// ── Company profile form ─────────────────────────────────────────────────────

const PREFIX = /^[A-Z][A-Z0-9]{1,9}$/;
const optionalText = z.string().trim().max(500).transform((v) => (v === "" ? null : v));

export const COMPANY_TIMEZONES = ["Asia/Phnom_Penh", "Asia/Bangkok", "Asia/Ho_Chi_Minh", "Asia/Singapore", "UTC"] as const;
export const COMPANY_CURRENCIES = ["USD", "KHR", "THB", "VND", "SGD", "EUR"] as const;

/** Mirrors the companies check constraints, so the form refuses what the database would. */
export const companyProfileSchema = z.object({
  name: z.string().trim().min(1, "Company name is required").max(200),
  code: z.string().trim().regex(/^[A-Z0-9]{2,10}$/, "Code: 2 to 10 capital letters or digits"),
  legal_name: optionalText,
  trading_name: optionalText,
  tax_id: optionalText,
  description: optionalText,
  status: z.enum(["active", "inactive"]),
  base_currency: z.string().regex(/^[A-Z]{3}$/, "Currency must be a 3-letter ISO code"),
  timezone: z.string().trim().min(1, "Time zone is required"),
  document_prefix: z
    .string()
    .trim()
    .transform((v) => (v === "" ? null : v))
    .refine((v) => v === null || PREFIX.test(v), "Document prefix: a capital letter, then 1 to 9 capitals or digits"),
  project_code_prefix: z.string().trim().regex(PREFIX, "Project prefix: a capital letter, then 1 to 9 capitals or digits"),
});

export type CompanyProfileInput = z.input<typeof companyProfileSchema>;
export type CompanyProfilePatch = z.output<typeof companyProfileSchema>;
