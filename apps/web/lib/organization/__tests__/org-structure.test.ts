import { describe, expect, it } from "vitest";
import {
  departmentDeleteBlock,
  departmentFormSchema,
  departmentTree,
  descendantIds,
  parseMcodes,
  positionDeleteBlock,
  positionFormSchema,
  type OrgDepartment,
} from "../org-structure";

const dept = (id: string, code: string, parent: string | null, sort = 0): OrgDepartment => ({
  id,
  company_id: "c",
  department_code: code,
  department_name: code,
  description: null,
  parent_id: parent,
  department_head: null,
  head_position_id: null,
  mcodes: [],
  is_active: true,
  sort_order: sort,
});

describe("parseMcodes", () => {
  it("normalises, de-duplicates and sorts", () => {
    expect(parseMcodes("m04, M03 M04")).toEqual({ mcodes: ["M03", "M04"], invalid: [] });
  });
  it("reports codes outside M00 to M15", () => {
    expect(parseMcodes("M16, X1, M15").invalid).toEqual(["M16", "X1"]);
  });
});

describe("departmentTree", () => {
  const list = [dept("eng", "ENG", "pmo", 5), dept("pmo", "PMO", "mgt", 4), dept("mgt", "MGT", null, 1), dept("bd", "BD", "mgt", 2)];
  it("orders parents before children, siblings by sort order", () => {
    expect(departmentTree(list).map((r) => `${r.item.department_code}:${r.depth}`)).toEqual(["MGT:0", "BD:1", "PMO:1", "ENG:2"]);
  });
  it("shows a row with a missing parent at the top, and never loses a row in a loop", () => {
    const loop = [dept("a", "A", "b"), dept("b", "B", "a"), dept("x", "X", "gone")];
    const codes = departmentTree(loop).map((r) => r.item.department_code).sort();
    expect(codes).toEqual(["A", "B", "X"]);
  });
  it("lists an item and everything under it, so none can become its parent", () => {
    expect([...descendantIds(list, (d) => d.parent_id, "pmo")].sort()).toEqual(["eng", "pmo"]);
  });
});

describe("delete rules mirror the database", () => {
  it("blocks a department in use", () => {
    expect(departmentDeleteBlock({ staff: 2, positions: 0, children: 0 })).toMatch(/2 staff/);
    expect(departmentDeleteBlock({ staff: 0, positions: 1, children: 0 })).toMatch(/position/);
    expect(departmentDeleteBlock({ staff: 0, positions: 0, children: 3 })).toMatch(/sub-department/);
    expect(departmentDeleteBlock({ staff: 0, positions: 0, children: 0 })).toBeNull();
  });
  it("blocks a position in use", () => {
    expect(positionDeleteBlock({ staff: 0, reports: 0, heads: 1 })).toMatch(/heads a department/);
    expect(positionDeleteBlock({ staff: 0, reports: 0, heads: 0 })).toBeNull();
  });
});

describe("form schemas", () => {
  const baseDept = {
    department_code: "qs",
    department_name: "QS & Commercial",
    description: "",
    parent_id: "",
    department_head: "",
    head_position_id: "",
    mcodes: "M08",
    is_active: true,
  };
  it("accepts a department, upper-cases the code and turns blanks into null", () => {
    const r = departmentFormSchema.parse(baseDept);
    expect(r.department_code).toBe("QS");
    expect(r.parent_id).toBeNull();
    expect(r.mcodes).toEqual(["M08"]);
  });
  it("refuses a bad code or module code", () => {
    expect(departmentFormSchema.safeParse({ ...baseDept, department_code: "Q S" }).success).toBe(false);
    expect(departmentFormSchema.safeParse({ ...baseDept, mcodes: "M99" }).success).toBe(false);
  });
  it("accepts a position and checks the authority level", () => {
    const base = {
      position_code: "qs-snr",
      position_name: "Senior QS",
      description: "",
      department_id: "d1",
      reports_to_position_id: "",
      authority_level: "L5",
      grade: "",
      is_active: true,
    };
    expect(positionFormSchema.parse(base).position_code).toBe("QS-SNR");
    expect(positionFormSchema.parse({ ...base, authority_level: "" }).authority_level).toBeNull();
    expect(positionFormSchema.safeParse({ ...base, authority_level: "L9" }).success).toBe(false);
    expect(positionFormSchema.safeParse({ ...base, department_id: "" }).success).toBe(false);
  });
});
