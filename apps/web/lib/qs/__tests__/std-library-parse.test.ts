import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { parseLibraryWorkbook } from "@/lib/qs/std-library/parse-library";

function workbook(library: unknown[][]) {
  const wb = XLSX.utils.book_new();
  const add = (name: string, rows: unknown[][]) =>
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), name);
  add("Units", [
    ["Standard Units"],
    ["Unit", "Name", "Use for", "Decimals (§8.3)", null, "Old / wrong unit", "Use instead"],
    ["m3", "Cubic metre", "Volume", 3, null, "cum", "m3"],
    ["kg", "Kilogram", "Rebar", 2, null, "t", "kg (x1000)"],
  ]);
  add("Sub Elements", [
    ["Sub Elements"],
    ["Code", "Sub Element", "Unit", "Attribute 1", "Attribute 2", "Measurement Rule"],
    ["CON", "Concrete", "m3", "Grade", null, "Net volume"],
  ]);
  add("Hierarchy", [
    ["Breakdown"],
    ["Code Prefix", "Budget Package (PNC)", "RFQ Package"],
    ["CS-SUP-COL", "B.02", "RFQ-CON"],
  ]);
  add("Library", [
    ["Library Code", "Disc", "Section Code", "Sub Section Code", "Sub Element Code", "Standard Description", "Unit", "Status", "Rev Added"],
    ...library,
  ]);
  return wb;
}

const item = (code: string, unit = "m3", status = "Approved") =>
  [code, "CS", "SUP", "COL", "CON", "Concrete, columns", unit, status, "R002"];

describe("parseLibraryWorkbook", () => {
  it("reads units with old spellings, packages and the revision from the file name", () => {
    const { payload, problems } = parseLibraryWorkbook(workbook([item("CS-SUP-COL-CON-001")]), "Library R001.xlsx");
    expect(problems).toEqual([]);
    expect(payload.revision).toBe("R001");
    expect(payload.units.map((u) => [u.unit, u.decimals, u.aliases])).toEqual([["m3", 3, ["cum"]], ["kg", 2, ["t"]]]);
    expect(payload.items[0]).toMatchObject({ code: "CS-SUP-COL-CON-001", budget_package: "B.02", rfq_package: "RFQ-CON" });
  });

  it("falls back to the newest Rev Added for the revision", () => {
    expect(parseLibraryWorkbook(workbook([item("CS-SUP-COL-CON-001")]), "library.xlsx").payload.revision).toBe("R002");
  });

  it("reports duplicate codes, unknown units and unknown statuses", () => {
    const { problems } = parseLibraryWorkbook(
      workbook([item("A-B-C-D-001"), item("A-B-C-D-001"), item("A-B-C-D-002", "pcs", "Maybe")]),
      "Library R001.xlsx",
    );
    expect(problems).toEqual([
      "A-B-C-D-001: duplicate Library Code.",
      'A-B-C-D-002: unit "pcs" is not on the Units sheet.',
      'A-B-C-D-002: unknown status "Maybe".',
    ]);
  });
});
