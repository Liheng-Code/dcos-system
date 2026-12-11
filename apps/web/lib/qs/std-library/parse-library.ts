// Reads the CMED QS Standard Library workbook into the payload of qs_std_library_load().
// Pure: takes sheet rows, so it can be tested without a browser or a database.
import * as XLSX from "xlsx";

export interface StdUnit {
  unit: string;
  name: string;
  use_for: string | null;
  decimals: number;
  aliases: string[];
  sort_order: number;
}

export interface StdSubElement {
  code: string;
  name: string;
  unit: string;
  attribute_labels: string[];
  measurement_rule: string | null;
  included: string | null;
  excluded: string | null;
}

export interface StdItem {
  code: string;
  discipline: string;
  section_code: string;
  section_name: string | null;
  sub_section_code: string;
  sub_section_name: string | null;
  sub_element_code: string;
  sub_element_name: string | null;
  item_name: string | null;
  attributes: string[];
  description: string;
  unit: string;
  status: string;
  budget_package: string | null;
  rfq_package: string | null;
  rev_added: string | null;
  date_added: string | null;
  notes: string | null;
  sort_order: number;
}

export interface StdLibraryPayload {
  revision: string;
  file_name: string;
  units: StdUnit[];
  sub_elements: StdSubElement[];
  items: StdItem[];
}

export interface ParsedLibrary {
  payload: StdLibraryPayload;
  /** Anything here stops the load. */
  problems: string[];
}

type Row = unknown[];

const STATUSES = ["Approved", "Draft", "Obsolete"];

const text = (v: unknown): string =>
  v === null || v === undefined ? "" : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).trim();
const orNull = (v: unknown): string | null => text(v) || null;

/** Rows below the header row, as objects keyed by header text. */
function table(wb: XLSX.WorkBook, sheet: string, required: string[], problems: string[]) {
  const ws = wb.Sheets[sheet];
  if (!ws) {
    problems.push(`Sheet "${sheet}" is missing.`);
    return { rows: [] as { get: (name: string) => unknown; raw: Row }[], head: [] as string[] };
  }
  const grid = XLSX.utils.sheet_to_json<Row>(ws, { header: 1, defval: null, blankrows: false });
  const at = grid.findIndex((r) => required.every((h) => r.some((c) => text(c) === h)));
  if (at < 0) {
    problems.push(`Sheet "${sheet}": header row with ${required.join(", ")} not found.`);
    return { rows: [], head: [] };
  }
  const head = grid[at].map(text);
  const rows = grid.slice(at + 1).map((raw) => ({
    raw,
    get: (name: string) => raw[head.indexOf(name)],
  }));
  return { rows, head };
}

export function parseLibraryWorkbook(wb: XLSX.WorkBook, fileName: string): ParsedLibrary {
  const problems: string[] = [];

  // Units: the standard units on the left, old spellings on the right of the same sheet.
  const unitSheet = table(wb, "Units", ["Unit", "Name", "Old / wrong unit", "Use instead"], problems);
  const aliases = new Map<string, string[]>();
  for (const r of unitSheet.rows) {
    const old = text(r.get("Old / wrong unit"));
    const use = text(r.get("Use instead")).replace(/\s*\(.*\)$/, "");
    if (old && use) aliases.set(use, [...(aliases.get(use) ?? []), old]);
  }
  const decimalsColumn = unitSheet.head.findIndex((h) => h.startsWith("Decimals"));
  const units: StdUnit[] = unitSheet.rows
    .filter((r) => text(r.get("Unit")))
    .map((r, i) => ({
      unit: text(r.get("Unit")),
      name: text(r.get("Name")),
      use_for: orNull(r.get("Use for")),
      decimals: Number(r.raw[decimalsColumn] ?? 2),
      aliases: aliases.get(text(r.get("Unit"))) ?? [],
      sort_order: i,
    }));
  const unitCodes = new Set(units.map((u) => u.unit));

  const subSheet = table(wb, "Sub Elements", ["Code", "Sub Element", "Unit"], problems);
  const subElements: StdSubElement[] = subSheet.rows
    .filter((r) => text(r.get("Code")))
    .map((r) => ({
      code: text(r.get("Code")),
      name: text(r.get("Sub Element")),
      unit: text(r.get("Unit")),
      attribute_labels: [1, 2, 3, 4].map((n) => text(r.get(`Attribute ${n}`))).filter(Boolean),
      measurement_rule: orNull(r.get("Measurement Rule")),
      included: orNull(r.get("Included in rate")),
      excluded: orNull(r.get("Excluded / measured separately")),
    }));
  const subCodes = new Set(subElements.map((s) => s.code));

  // Budget and RFQ package per code prefix (DISC-SEC-SUB).
  const hierarchy = table(wb, "Hierarchy", ["Code Prefix", "Budget Package (PNC)"], problems);
  const packages = new Map(
    hierarchy.rows.map((r) => [
      text(r.get("Code Prefix")),
      { budget: orNull(r.get("Budget Package (PNC)")), rfq: orNull(r.get("RFQ Package")) },
    ]),
  );

  const lib = table(wb, "Library", ["Library Code", "Standard Description", "Unit", "Status"], problems);
  const items: StdItem[] = [];
  const seen = new Set<string>();
  for (const r of lib.rows) {
    const code = text(r.get("Library Code"));
    if (!code) continue;
    const item: StdItem = {
      code,
      discipline: text(r.get("Disc")),
      section_code: text(r.get("Section Code")),
      section_name: orNull(r.get("Section")),
      sub_section_code: text(r.get("Sub Section Code")),
      sub_section_name: orNull(r.get("Sub Section")),
      sub_element_code: text(r.get("Sub Element Code")),
      sub_element_name: orNull(r.get("Sub Element")),
      item_name: orNull(r.get("Item Name")),
      attributes: [1, 2, 3, 4].map((n) => text(r.get(`Attribute ${n}`))).filter(Boolean),
      description: text(r.get("Standard Description")),
      unit: text(r.get("Unit")),
      status: text(r.get("Status")),
      budget_package: packages.get(code.split("-").slice(0, 3).join("-"))?.budget ?? null,
      rfq_package: packages.get(code.split("-").slice(0, 3).join("-"))?.rfq ?? null,
      rev_added: orNull(r.get("Rev Added")),
      date_added: orNull(r.get("Date Added")),
      notes: orNull(r.get("Library Owner Notes")),
      sort_order: items.length,
    };
    if (seen.has(code)) problems.push(`${code}: duplicate Library Code.`);
    seen.add(code);
    if (!item.description) problems.push(`${code}: no Standard Description.`);
    if (!unitCodes.has(item.unit)) problems.push(`${code}: unit "${item.unit}" is not on the Units sheet.`);
    if (!subCodes.has(item.sub_element_code))
      problems.push(`${code}: sub element "${item.sub_element_code}" is not on the Sub Elements sheet.`);
    if (!STATUSES.includes(item.status)) problems.push(`${code}: unknown status "${item.status}".`);
    items.push(item);
  }
  for (const s of subElements) {
    if (!unitCodes.has(s.unit)) problems.push(`Sub element ${s.code}: unit "${s.unit}" is not on the Units sheet.`);
  }
  if (lib.rows.length && !items.length) problems.push("The Library sheet has no items.");

  // "… Library R001.xlsx"; otherwise the newest "Rev Added".
  const revision =
    /R\d{3}/.exec(fileName)?.[0] ?? items.map((i) => i.rev_added ?? "").sort().at(-1) ?? "";
  if (!revision) problems.push("No library revision (R001, …) in the file name or the items.");

  return {
    payload: { revision, file_name: fileName, units, sub_elements: subElements, items },
    problems,
  };
}
