import { describe, expect, it } from "vitest";
import { checkImport, type LibraryRef } from "@/lib/qs/boq-import/check-import";
import type { BoqFile, SheetRow, TemplateInfo } from "@/lib/qs/boq-import/read-templates";

const library: LibraryRef = {
  revision: "R001",
  items: new Map([["CS-SUP-COL-CON-001", { unit: "m3", description: "Concrete, columns", status: "Approved" }]]),
  units: new Map([["m3", 3], ["m", 2]]),
};
const info: TemplateInfo = {
  docNo: "MOCK-CMED-BOQ-CS-001", projectCode: "MOCK", discipline: "CS", revision: "R00", status: "INT01", libraryRevision: "R001",
};

const boqRow = (over: Partial<SheetRow> = {}): SheetRow => ({
  _row: 6, "Building": "BA", "Level": "06-GF", "Zone / Area ID": "Z-A", "Element ID / Type Mark": "",
  "Library Code": "CS-SUP-COL-CON-001", "Standard Description": "Concrete, columns", "Unit": "m3", "Quantity": 10,
  "Material Rate": 96, "Labour Rate": 14, "Plant Rate": 6, "Amount": 1160, "Check": "OK", "Rate Check": "MANUAL",
  ...over,
});
const run = (rows: SheetRow[], over: Partial<TemplateInfo> = {}) => {
  const boq: BoqFile = { info: { ...info, ...over }, rows };
  return checkImport(boq, library, []);
};
const rules = (rows: SheetRow[]) => run(rows).findings.map((f) => f.rule);

describe("checkImport", () => {
  it("passes a consistent BoQ and totals the amounts", () => {
    expect(run([boqRow()])).toMatchObject({ result: "pass", lines: 1, netTotal: 1160, findings: [] });
  });

  it("rejects a duplicate line and an empty revision", () => {
    expect(rules([boqRow(), boqRow({ _row: 7 })])).toEqual(["E03"]);
    expect(run([boqRow()], { revision: "" }).findings.map((f) => f.rule)).toEqual(["E02"]);
  });

  it("rejects typed-over formulas, wrong amounts and unknown template results", () => {
    expect(rules([boqRow({ "Unit": "m", "Standard Description": "Concrete", "Amount": 1 })]))
      .toEqual(["E13", "E14", "E19"]);
    expect(rules([boqRow({ "Check": "TAG REQUIRED IN ELEMENT ID" })])).toEqual(["E25"]);
    expect(rules([boqRow({ "Check": "" })])).toEqual(["E24"]);
  });

  it("blocks, without rejecting, a new item, a desk rate and a missing rate", () => {
    const out = run([boqRow({ "Library Code": "NEW-001", "Check": "PENDING NEW ITEM", "Rate Check": "NO RATE" })]);
    expect(out.result).toBe("blocked");
    expect(out.findings.map((f) => f.rule)).toEqual(["B01", "B02"]);
    expect(rules([boqRow({ "Rate Check": "LIBRARY – DESK, VERIFY" })])).toEqual(["B03"]);
  });

  it("warns about a Draft item and an older library revision without blocking", () => {
    const out = run([boqRow({ "Check": "VERIFY DRAFT ITEM" })], { libraryRevision: "R000" });
    expect(out.result).toBe("pass");
    expect(out.findings.map((f) => f.rule)).toEqual(["W02", "W01"]);
  });
});
