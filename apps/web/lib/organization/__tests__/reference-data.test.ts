import { describe, expect, it } from "vitest";
import {
  companyProfileSchema,
  groupReferenceLists,
  numberingExample,
  numberingFormat,
  type ReferenceListRow,
} from "../reference-data";

const company = { document_prefix: "OPC", project_code_prefix: "DCOS" };

describe("numberingFormat (mirrors public.numbering_format)", () => {
  it("pads the running number and fills the year", () => {
    expect(numberingFormat("{PREFIX}-{YYYY}-{NNN}", 2026, 7, { PREFIX: "DCOS" })).toBe("DCOS-2026-007");
  });
  it("grows past the padding", () => {
    expect(numberingFormat("EMP-{NNNN}", 2026, 12345)).toBe("EMP-12345");
  });
  it("takes scope keys in any case and upper-cases values", () => {
    expect(numberingFormat("{PREFIX}-{AREA}-{TYPE}-{NNN}", 2026, 2, { prefix: "opc", area: "qs", type: "tmp" })).toBe(
      "OPC-QS-TMP-002",
    );
  });
  it("refuses a missing token or a pattern without a running number", () => {
    expect(() => numberingFormat("X-{AREA}-{NNN}", 2026, 1)).toThrow(/needs a value for \{AREA\}/);
    expect(() => numberingFormat("X-{YYYY}", 2026, 1)).toThrow(/no \{N\} run/);
  });
});

describe("numberingExample", () => {
  it("uses the company prefixes as numbering_next does", () => {
    expect(numberingExample({ entity: "project", pattern: "{PREFIX}-{YYYY}-{NNN}", start_value: 1 }, company, 2026)).toBe(
      "DCOS-2026-001",
    );
    expect(
      numberingExample({ entity: "company_document", pattern: "{PREFIX}-{AREA}-{TYPE}-{NNN}", start_value: 1 }, company, 2026),
    ).toBe("OPC-QS-RPT-001");
    expect(
      numberingExample({ entity: "project_document", pattern: "{PROJECT}-{AREA}-{TYPE}-{NNN}", start_value: 1 }, company, 2026),
    ).toBe("DCOS-2026-001-QS-RPT-001");
  });
  it("shows the problem instead of throwing", () => {
    expect(
      numberingExample({ entity: "company_document", pattern: "{PREFIX}-{NNN}", start_value: 1 }, { ...company, document_prefix: null }, 2026),
    ).toMatch(/needs a value for \{PREFIX\}/);
  });
});

describe("groupReferenceLists", () => {
  const row = (list_key: ReferenceListRow["list_key"], code: string, sort_order: number): ReferenceListRow => ({
    id: code,
    list_key,
    code,
    label: code,
    description: null,
    sort_order,
    module_key: null,
    department_code: null,
    is_active: true,
  });
  it("groups by list and sorts by sort order", () => {
    const g = groupReferenceLists([row("company_folder", "99_INBOX", 99), row("company_folder", "00_ORGANIZATION", 0), row("document_status", "DRAFT", 1)]);
    expect(g.company_folder.map((r) => r.code)).toEqual(["00_ORGANIZATION", "99_INBOX"]);
    expect(g.document_status).toHaveLength(1);
    expect(g.project_section).toEqual([]);
  });
});

describe("companyProfileSchema", () => {
  const valid = {
    name: "Construction-DCOS",
    code: "OPC",
    legal_name: "",
    trading_name: "Construction-DCOS",
    tax_id: "",
    description: "",
    status: "active" as const,
    base_currency: "USD",
    timezone: "Asia/Phnom_Penh",
    document_prefix: "OPC",
    project_code_prefix: "DCOS",
  };
  it("accepts the Construction-DCOS profile and turns blanks into null", () => {
    const r = companyProfileSchema.parse(valid);
    expect(r.legal_name).toBeNull();
    expect(r.document_prefix).toBe("OPC");
  });
  it("refuses what the database check constraints refuse", () => {
    expect(companyProfileSchema.safeParse({ ...valid, base_currency: "usd" }).success).toBe(false);
    expect(companyProfileSchema.safeParse({ ...valid, project_code_prefix: "1X" }).success).toBe(false);
    expect(companyProfileSchema.safeParse({ ...valid, document_prefix: "O" }).success).toBe(false);
    expect(companyProfileSchema.safeParse({ ...valid, document_prefix: "" }).data?.document_prefix).toBeNull();
  });
});
