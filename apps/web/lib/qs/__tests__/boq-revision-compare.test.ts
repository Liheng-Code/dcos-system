import { describe, expect, it } from "vitest";
import { asCurrentLines, compareLines, type DraftLine } from "@/lib/qs/boq-import/draft-lines";

const line = (key: string, quantity: number, material = 96): DraftLine => ({
  line_key: key, excel_row: 6, building: "BA", level: "06-GF", zone: "Z-A", library_code: key, element_id: "",
  floor_id: "", section: "", sub_section: "", sub_element: "", description: "", unit: "m3", quantity,
  material_rate: material, labour_rate: 14, plant_rate: 6, amount: null, brand: "", remarks: "", budget_package: "",
});

describe("comparing one BoQ revision with the one before", () => {
  it("counts added, changed, removed and unchanged lines", () => {
    const before = [line("A", 10), line("B", 5), line("C", 2)];
    const after = [line("A", 10), line("B", 6), line("D", 1)];
    const c = compareLines(after, asCurrentLines(before));
    const kinds = Object.fromEntries(["added", "changed", "removed"].map((k) => [k, c.changes.filter((x) => x.kind === k).length]));
    expect(kinds).toEqual({ added: 1, changed: 1, removed: 1 });
    expect(c.unchanged).toBe(1);
  });

  it("treats a rate change as a change", () => {
    const c = compareLines([line("A", 10, 100)], asCurrentLines([line("A", 10)]));
    expect(c.changes).toMatchObject([{ kind: "changed", oldRate: 116, newRate: 120 }]);
  });

  it("shows every line as added for the first revision", () => {
    expect(compareLines([line("A", 1), line("B", 2)], asCurrentLines([])).changes.every((x) => x.kind === "added")).toBe(true);
  });
});
