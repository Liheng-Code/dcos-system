// Reads the filled CMED BoQ template (doc 02-08-00-46). Formula results are taken as Excel saved
// them. Columns are found by header name, so moving a column does not break the import.
import * as XLSX from "xlsx";

export type Cell = unknown;
export type SheetRow = Record<string, Cell> & { _row: number };

export interface ReadProblem {
  row: number | null;
  message: string;
}

export interface TemplateInfo {
  /** BoQ document number without its revision, e.g. ITC-CMED-BOQ-CS-001. */
  docNo: string;
  projectCode: string;
  discipline: string;
  revision: string;
  status: string;
  libraryRevision: string;
}

export interface BoqFile {
  info: TemplateInfo;
  rows: SheetRow[];
}

interface SheetSpec {
  name: string;
  headerRow: number;
  columns: string[];
}

const BOQ_SHEET: SheetSpec = {
  name: "BoQ Input",
  headerRow: 5,
  columns: ["Building", "Level", "Zone / Area ID", "Element ID / Type Mark", "Library Code", "Standard Description",
    "Unit", "Quantity", "Material Rate", "Labour Rate", "Plant Rate", "Amount", "Check", "Rate Check"],
};

export const text = (v: Cell): string =>
  v === null || v === undefined ? "" : String(v).replace(/\s+/g, " ").trim();

/** All rows of a sheet with their Excel row numbers (index 0 = row 1). */
function grid(ws: XLSX.WorkSheet): Cell[][] {
  const ref = ws["!ref"];
  if (!ref) return [];
  const range = XLSX.utils.decode_range(ref);
  range.s = { r: 0, c: 0 };
  return XLSX.utils.sheet_to_json<Cell[]>(ws, { header: 1, defval: null, blankrows: true, range });
}

function readSheet(wb: XLSX.WorkBook, spec: SheetSpec, keys: string[], problems: ReadProblem[]) {
  const ws = wb.Sheets[spec.name];
  if (!ws) {
    problems.push({ row: null, message: `sheet '${spec.name}' is missing` });
    return [];
  }
  const rows = grid(ws);
  const head = (rows[spec.headerRow - 1] ?? []).map(text);
  const missing = spec.columns.filter((c) => !head.includes(c));
  if (missing.length) {
    problems.push({ row: spec.headerRow, message: `${spec.name}: missing columns ${missing.join(", ")}` });
    return [];
  }
  const out: SheetRow[] = [];
  rows.slice(spec.headerRow).forEach((raw, i) => {
    const record: SheetRow = { _row: spec.headerRow + 1 + i };
    head.forEach((h, c) => {
      if (h && !(h in record)) record[h] = raw[c] ?? null;
    });
    if (keys.some((k) => text(record[k]))) out.push(record);
  });
  return out;
}

/** "Project Info": values are in column B. */
function readInfo(wb: XLSX.WorkBook, problems: ReadProblem[]): TemplateInfo {
  const ws = wb.Sheets["Project Info"];
  if (!ws) problems.push({ row: null, message: "sheet 'Project Info' is missing" });
  const b = (row: number) => (ws ? text(ws[`B${row}`]?.v) : "");
  return {
    docNo: b(12).replace(/-R\d+(-INT\d+)?$/i, ""),
    projectCode: b(5),
    discipline: b(6),
    revision: b(7),
    status: b(8),
    libraryRevision: b(14),
  };
}

export function readBoqWorkbook(wb: XLSX.WorkBook, problems: ReadProblem[]): BoqFile {
  return {
    info: readInfo(wb, problems),
    rows: readSheet(wb, BOQ_SHEET, ["Library Code", "Quantity"], problems),
  };
}
