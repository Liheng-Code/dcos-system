import type { TenderBoqItem } from "@/lib/qs/tender-cost-service";

/** Columns of the BOQ line table. Location and Element each merge several fields into one column. */
export type BoqColumnId =
  | "description" | "location" | "element" | "unit" | "qty"
  | "labor_net" | "labor_margin" | "labor_rate" | "material_net" | "material_margin" | "material_rate"
  | "total_rate" | "amount" | "budget_code" | "discipline" | "item_code" | "rate_source";

export interface BoqColumn {
  id: BoqColumnId;
  label: string;
  align: "left" | "right";
}

export const BOQ_COLUMNS: BoqColumn[] = [
  { id: "description", label: "Description", align: "left" },
  { id: "location", label: "Location", align: "left" },
  { id: "element", label: "Element", align: "left" },
  { id: "unit", label: "Unit", align: "left" },
  { id: "qty", label: "Qty", align: "right" },
  { id: "labor_net", label: "Labour net", align: "right" },
  { id: "labor_margin", label: "Labour margin", align: "right" },
  { id: "labor_rate", label: "Labour rate", align: "right" },
  { id: "material_net", label: "Material net", align: "right" },
  { id: "material_margin", label: "Material margin", align: "right" },
  { id: "material_rate", label: "Material rate", align: "right" },
  { id: "total_rate", label: "Rate", align: "right" },
  { id: "amount", label: "Amount", align: "right" },
  { id: "budget_code", label: "Budget code", align: "left" },
  { id: "discipline", label: "Discipline", align: "left" },
  { id: "item_code", label: "Item code", align: "left" },
  { id: "rate_source", label: "Rate source", align: "left" },
];

export const BOQ_COLUMN_IDS = BOQ_COLUMNS.map((c) => c.id);

/** Two ready-made column sets: what a line costs, and how its rate is built. */
export const COLUMN_PRESETS = {
  simple: ["description", "location", "element", "unit", "qty", "total_rate", "amount"],
  pricing: ["description", "unit", "qty", "labor_net", "labor_margin", "labor_rate", "material_net", "material_margin", "material_rate", "total_rate", "amount"],
} satisfies Record<string, BoqColumnId[]>;
export type ColumnPreset = keyof typeof COLUMN_PRESETS;

const isColumnId = (v: string): v is BoqColumnId => (BOQ_COLUMN_IDS as string[]).includes(v);

/** Column ids saved before Location and Element were merged map onto the merged columns. */
const LEGACY_COLUMN: Record<string, BoqColumnId> = {
  level: "location", building_code: "location",
  section: "element", sub_section: "element", sub_element: "element",
};

/** Known column ids in order, without repeats; old ids are converted. Description is always kept. */
export function normaliseColumns(ids: string[]): BoqColumnId[] {
  const out: BoqColumnId[] = [];
  for (const raw of ids) {
    const id = LEGACY_COLUMN[raw] ?? raw;
    if (isColumnId(id) && !out.includes(id)) out.push(id);
  }
  if (!out.includes("description")) out.unshift("description");
  return out;
}

/** "simple" or "pricing" when the visible columns are exactly that set, in that order; otherwise "custom". */
export function presetOf(visible: BoqColumnId[]): ColumnPreset | "custom" {
  for (const [name, ids] of Object.entries(COLUMN_PRESETS) as [ColumnPreset, BoqColumnId[]][]) {
    if (ids.length === visible.length && ids.every((id, i) => visible[i] === id)) return name;
  }
  return "custom";
}

/** How the list is grouped; "matrix" swaps the list for the quantity matrix. */
export type BoqGrouping = "none" | "budget_code" | "level" | "section";
export type BoqLayout = BoqGrouping | "matrix";
export const LAYOUTS: { value: BoqLayout; label: string; hint: string }[] = [
  { value: "budget_code", label: "Budget code", hint: "One heading per budget code" },
  { value: "level", label: "Location", hint: "One heading per building and level" },
  { value: "section", label: "Section", hint: "One heading per section" },
  { value: "none", label: "No grouping", hint: "One plain list" },
  { value: "matrix", label: "Quantity matrix", hint: "Quantities by building and level (LBS)" },
];
export const isLayout = (v: unknown): v is BoqLayout => LAYOUTS.some((l) => l.value === v);

/** Views saved before grouping replaced Main / Detail / Flat. */
export function layoutFromLegacy(view: string): BoqLayout {
  if (isLayout(view)) return view;
  if (view === "flat") return "none";
  return "budget_code"; // main, detail
}

/** A BOQ line with the budget code it sits under. */
export type BoqLine = TenderBoqItem & { _budgetCode: string; _budgetName: string };

export const UNCODED = "Unclassified";

/** "BA · 06-GF"; "All levels" for unallocated lines. */
export function locationOf(item: Pick<TenderBoqItem, "building_code" | "level">): string {
  const level = !item.level || item.level === "All" ? "All levels" : item.level;
  return item.building_code ? `${item.building_code} · ${level}` : level;
}

/** Section › Sub section, and the sub element under it. */
export function elementOf(item: Pick<TenderBoqItem, "section" | "sub_section" | "sub_element">): { main: string; sub: string } {
  const sub = item.sub_section && item.sub_section !== "—" ? item.sub_section : "";
  return { main: [item.section, sub].filter(Boolean).join(" › "), sub: item.sub_element ?? "" };
}

export interface LineGroup {
  key: string;
  label: string;
  /** Lines without a budget code: shown as a to-do heading. */
  todo?: boolean;
  lines: BoqLine[];
  subtotal: number;
}

/** Splits lines into headed groups. Budget codes keep the BOQ's order, uncoded last; others sort by name. */
export function groupLines(lines: BoqLine[], grouping: BoqGrouping): LineGroup[] {
  if (grouping === "none") {
    return [{ key: "all", label: "", lines, subtotal: lines.reduce((s, l) => s + (l.total_amount ?? 0), 0) }];
  }
  const map = new Map<string, LineGroup>();
  for (const line of lines) {
    let key: string;
    let label: string;
    if (grouping === "budget_code") {
      key = line._budgetCode;
      label = line._budgetCode === UNCODED ? "No budget code" : `${line._budgetCode} — ${line._budgetName}`;
    } else if (grouping === "level") {
      key = label = locationOf(line);
    } else {
      key = label = line.section || "No section";
    }
    let g = map.get(key);
    if (!g) {
      g = { key, label, lines: [], subtotal: 0, todo: grouping === "budget_code" && key === UNCODED };
      map.set(key, g);
    }
    g.lines.push(line);
    g.subtotal += line.total_amount ?? 0;
  }
  const groups = [...map.values()];
  if (grouping === "budget_code") return [...groups.filter((g) => !g.todo), ...groups.filter((g) => g.todo)];
  return groups.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
}

/** Labour and material rates of a line: net plus margin. */
export function rateParts(item: Pick<TenderBoqItem, "labor_net_cost" | "labor_margin_pct" | "material_net_cost" | "material_margin_pct">) {
  const laborNet = item.labor_net_cost ?? 0;
  const laborMargin = item.labor_margin_pct ?? 0;
  const materialNet = item.material_net_cost ?? 0;
  const materialMargin = item.material_margin_pct ?? 0;
  const laborRate = laborNet * (1 + laborMargin / 100);
  const materialRate = materialNet * (1 + materialMargin / 100);
  return { laborNet, laborMargin, laborRate, materialNet, materialMargin, materialRate, totalRate: laborRate + materialRate };
}

/** Case-insensitive search over the text a QS would look a line up by. */
export function matchesSearch(line: BoqLine, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [line.description, line.item_code, line._budgetCode, line._budgetName, line.level, line.building_code,
    line.section, line.sub_section, line.sub_element, line.discipline]
    .some((v) => (v ?? "").toLowerCase().includes(q));
}
