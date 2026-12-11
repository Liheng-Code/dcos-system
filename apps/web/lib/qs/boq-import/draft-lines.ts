// A checked BoQ as it is saved (qs_boq_import_lines), and what accepting it would change in the tender BOQ.
// Rounding mirrors qs_boq_import_accept: the tender BOQ keeps 2 decimals. Pure: no database, no browser.
import { text, type BoqFile, type Cell } from "./read-templates";

export interface DraftLine {
  line_key: string;
  excel_row: number;
  building: string;
  level: string;
  floor_id: string;
  zone: string;
  element_id: string;
  library_code: string;
  section: string;
  sub_section: string;
  sub_element: string;
  description: string;
  unit: string;
  quantity: number;
  material_rate: number | null;
  labour_rate: number | null;
  plant_rate: number | null;
  amount: number | null;
  brand: string;
  remarks: string;
  budget_package: string;
}

/** An imported line as it stands in the tender BOQ today. */
export interface CurrentLine {
  qs_line_key: string;
  qs_std_code: string;
  building_code: string;
  level: string;
  element_id: string | null;
  quantity: number;
  unit_rate: number;
}

export interface Change {
  kind: "added" | "removed" | "changed";
  location: string;
  code: string;
  oldQuantity: number | null;
  newQuantity: number | null;
  oldRate: number | null;
  newRate: number | null;
}

export interface Comparison {
  changes: Change[];
  unchanged: number;
  /** Total of this BoQ as the tender BOQ will hold it, and as Excel calculated it. */
  dcosTotal: number;
  excelTotal: number;
}

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const number = (v: Cell): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const location = (building: string, level: string, element: string | null) =>
  [building, level, element].filter(Boolean).join(" · ");

export const unitRate = (l: DraftLine) =>
  round2(round2((l.material_rate ?? 0) + (l.plant_rate ?? 0)) + round2(l.labour_rate ?? 0));

export function toDraftLines(boq: BoqFile): DraftLine[] {
  return boq.rows.map((r) => {
    const [building, level, zone, code, element] = ["Building", "Level", "Zone / Area ID", "Library Code",
      "Element ID / Type Mark"].map((k) => text(r[k]));
    return {
      line_key: [building, level, zone, code, element].join("|"),
      excel_row: r._row,
      building, level, zone,
      library_code: code,
      element_id: element,
      floor_id: text(r["Floor ID"]),
      section: text(r["Section"]),
      sub_section: text(r["Sub Section"]),
      sub_element: text(r["Sub Element"]),
      description: text(r["Standard Description"]),
      unit: text(r["Unit"]),
      quantity: number(r["Quantity"]) ?? 0,
      material_rate: number(r["Material Rate"]),
      labour_rate: number(r["Labour Rate"]),
      plant_rate: number(r["Plant Rate"]),
      amount: number(r["Amount"]),
      brand: text(r["Brand"]),
      remarks: text(r["Remarks"]),
      budget_package: text(r["Budget Package"]),
    };
  });
}

export function compareLines(draft: DraftLine[], current: CurrentLine[]): Comparison {
  const before = new Map(current.map((c) => [c.qs_line_key, c]));
  const changes: Change[] = [];
  let unchanged = 0;
  for (const line of draft) {
    const old = before.get(line.line_key);
    before.delete(line.line_key);
    const quantity = round2(line.quantity);
    const rate = unitRate(line);
    if (old && old.quantity === quantity && old.unit_rate === rate) {
      unchanged += 1;
      continue;
    }
    changes.push({
      kind: old ? "changed" : "added",
      location: location(line.building, line.level, line.element_id),
      code: line.library_code,
      oldQuantity: old?.quantity ?? null, newQuantity: quantity,
      oldRate: old?.unit_rate ?? null, newRate: rate,
    });
  }
  // A line already at 0 was removed by an earlier revision.
  for (const old of before.values()) {
    if (old.quantity === 0) continue;
    changes.push({
      kind: "removed",
      location: location(old.building_code, old.level, old.element_id),
      code: old.qs_std_code,
      oldQuantity: old.quantity, newQuantity: 0,
      oldRate: old.unit_rate, newRate: old.unit_rate,
    });
  }
  return {
    changes,
    unchanged,
    dcosTotal: round2(draft.reduce((sum, l) => sum + round2(round2(l.quantity) * unitRate(l)), 0)),
    excelTotal: round2(draft.reduce((sum, l) => sum + (l.amount ?? 0), 0)),
  };
}

/** A saved revision's lines in the shape of tender BOQ lines, to compare one revision with the one before it. */
export function asCurrentLines(lines: DraftLine[]): CurrentLine[] {
  return lines.map((l) => ({
    qs_line_key: l.line_key,
    qs_std_code: l.library_code,
    building_code: l.building,
    level: l.level,
    element_id: l.element_id || null,
    quantity: round2(l.quantity),
    unit_rate: unitRate(l),
  }));
}
