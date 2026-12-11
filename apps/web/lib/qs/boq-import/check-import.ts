// The BoQ import rules of doc 02-08-00-46, with the same rule IDs as the local checker
// (04-QS Standard/tools/qs_import_checker.py). Change both together. The take-off (QTO) is checked
// locally only (owner decision 2026-12-11). Pure: no database, no browser.
import { text, type BoqFile, type Cell, type ReadProblem, type SheetRow } from "./read-templates";

export interface LibraryItem {
  unit: string;
  description: string;
  status: string;
}

export interface LibraryRef {
  revision: string;
  items: Map<string, LibraryItem>;
  /** Standard unit -> decimals. */
  units: Map<string, number>;
}

export type Level = "error" | "blocker" | "warning";

export interface Finding {
  rule: string;
  level: Level;
  row: number | null;
  message: string;
}

export type ImportResult = "pass" | "blocked" | "rejected";

export interface ImportCheck {
  result: ImportResult;
  findings: Finding[];
  lines: number;
  netTotal: number;
}

/** The BoQ template's own status words -> rule. Anything else that is not OK is E25. */
const TEMPLATE_CHECK: Record<string, string | null> = {
  "OK": null,
  "PENDING NEW ITEM": "B01",
  "CODE NOT IN LIBRARY": "E10",
  "OBSOLETE – CHOOSE ANOTHER": "E11",
  "LEVEL NOT STANDARD": "E15",
  "BUILDING NOT STANDARD": "E15",
  "VERIFY DRAFT ITEM": "W01",
};

const LEVEL_OF: Record<string, Level> = { E: "error", B: "blocker", W: "warning" };

const number = (v: Cell): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

function norm(v: Cell): string {
  return String(v ?? "")
    .replace(/\n/g, " ")
    .toLowerCase()
    .replace(/mm²/g, "mm2")
    .replace(/²/g, "2")
    .replace(/³/g, "3")
    .trim()
    .replace(/[.;]+$/, "")
    .replace(/\s+/g, " ");
}

const SEP = "\u0001";

export function checkImport(boq: BoqFile, library: LibraryRef, readProblems: ReadProblem[]): ImportCheck {
  const findings: Finding[] = [];
  const add = (rule: string, row: number | null, message: string) =>
    findings.push({ rule, level: LEVEL_OF[rule[0]], row, message });

  for (const p of readProblems) add("E01", p.row, p.message);

  const { info } = boq;
  if (!info.docNo) add("E02", null, "Project Info: BoQ document number is empty");
  if (!info.projectCode) add("E02", null, "Project Info: Project Code is empty");
  if (!info.discipline) add("E02", null, "Project Info: Discipline is empty");
  if (!info.revision) add("E02", null, "Project Info: Revision is empty");

  const used = boq.info.libraryRevision;
  if (used && library.revision && used < library.revision)
    add("W02", null, `built on library ${used}, current is ${library.revision}`);

  /** Checks the code, unit and quantity of a line; returns the library item when the code is a real one. */
  const common = (r: SheetRow): LibraryItem | null => {
    const code = text(r["Library Code"]);
    const unit = text(r["Unit"]);
    const item = library.items.get(code);
    const status = text(r["Check"]);
    let rule: string | null = null;
    if (!status) {
      add("E24", r._row, "Check is empty: open the file in Excel and save it");
    } else {
      rule = Object.hasOwn(TEMPLATE_CHECK, status) ? TEMPLATE_CHECK[status] : "E25";
      if (rule) add(rule, r._row, `${status} (${code})`);
    }
    const qty = number(r["Quantity"]);
    if (qty === null) add("E22", r._row, "Quantity is not a number");
    if (code.startsWith("NEW-")) return null;
    if (!item) {
      if (rule !== "E10") add("E10", r._row, `code '${code}' is not in the library`);
      return null;
    }
    if (!library.units.has(unit)) add("E12", r._row, `unit '${unit}' is not a standard unit`);
    else if (unit !== item.unit) add("E13", r._row, `unit '${unit}', library unit is '${item.unit}'`);
    const decimals = library.units.get(unit);
    if (qty !== null && decimals !== undefined && Math.abs(qty - Number(qty.toFixed(decimals))) > 1e-9)
      add("W03", r._row, `${qty} has more than ${decimals} decimals for ${unit}`);
    return item;
  };

  const seen = new Set<string>();
  let netTotal = 0;
  for (const r of boq.rows) {
    const item = common(r);
    const [building, level, zone, code, element] = ["Building", "Level", "Zone / Area ID", "Library Code",
      "Element ID / Type Mark"].map((k) => text(r[k]));
    const key = [building, level, zone, code, element].join(SEP);
    if (seen.has(key)) add("E03", r._row, `duplicate line ${[building, level, zone, code, element].join(" / ")}`);
    seen.add(key);
    if (item && norm(r["Standard Description"]) !== norm(item.description))
      add("E14", r._row, `library says: ${item.description}`);

    const qty = number(r["Quantity"]);
    const amount = number(r["Amount"]);

    const rateCheck = text(r["Rate Check"]);
    if (rateCheck === "NO RATE") add("B02", r._row, "no rate");
    else if (rateCheck.includes("DESK")) add("B03", r._row, "desk rate, not verified");
    else if (rateCheck.includes("REMARK REQUIRED")) add("E23", r._row, "manual rate without a remark");
    else if (!["OK", "MANUAL", "LIBRARY"].includes(rateCheck)) add("B05", r._row, `rate check: ${rateCheck}`);
    if (rateCheck !== "NO RATE") {
      const rate = (number(r["Material Rate"]) ?? 0) + (number(r["Labour Rate"]) ?? 0) + (number(r["Plant Rate"]) ?? 0);
      const expected = (qty ?? 0) * rate;
      if (amount === null || Math.abs(amount - expected) > 0.01)
        add("E19", r._row, `Amount ${text(r["Amount"])}, should be ${expected.toFixed(2)}`);
    }
    netTotal += amount ?? 0;
  }

  const result: ImportResult = findings.some((f) => f.level === "error")
    ? "rejected"
    : findings.some((f) => f.level === "blocker") ? "blocked" : "pass";
  return { result, findings, lines: boq.rows.length, netTotal: Math.round(netTotal * 100) / 100 };
}
