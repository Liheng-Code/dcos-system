import { describe, expect, it } from "vitest";
import {
  auditEventsQuerySchema,
  auditFieldChanges,
  auditTableLabel,
  formatAuditValue,
  humanizeField,
} from "@/lib/audit/audit-events";

describe("auditFieldChanges", () => {
  it("lists only the changed fields of an update, without bookkeeping columns", () => {
    const changes = auditFieldChanges({
      action: "update",
      old_values: { id: "1", department_name: "QS", description: null, updated_at: "a" },
      new_values: { id: "1", department_name: "QS & Commercial", description: null, updated_at: "b" },
      changed_fields: ["department_name", "updated_at"],
    });
    expect(changes).toEqual([{ field: "department_name", before: "QS", after: "QS & Commercial" }]);
  });

  it("works out changed fields when the event has none stored", () => {
    const changes = auditFieldChanges({
      action: "update",
      old_values: { a: 1, b: { x: 1 } },
      new_values: { a: 1, b: { x: 2 } },
      changed_fields: null,
    });
    expect(changes).toEqual([{ field: "b", before: { x: 1 }, after: { x: 2 } }]);
  });

  it("shows every set field of a create and of a delete", () => {
    expect(
      auditFieldChanges({ action: "insert", old_values: null, new_values: { id: "1", code: "MGT", parent_id: null }, changed_fields: null }),
    ).toEqual([{ field: "code", before: null, after: "MGT" }]);
    expect(
      auditFieldChanges({ action: "delete", old_values: { id: "1", code: "MGT" }, new_values: null, changed_fields: null }),
    ).toEqual([{ field: "code", before: "MGT", after: null }]);
  });

  it("keeps redacted markers as they are", () => {
    const changes = auditFieldChanges({
      action: "update",
      old_values: { phone: "[redacted]" },
      new_values: { phone: "[redacted]" },
      changed_fields: ["phone"],
    });
    expect(changes).toEqual([{ field: "phone", before: "[redacted]", after: "[redacted]" }]);
  });
});

describe("display helpers", () => {
  it("formats values", () => {
    expect(formatAuditValue(null)).toBe("—");
    expect(formatAuditValue("")).toBe('""');
    expect(formatAuditValue(12.5)).toBe("12.5");
    expect(formatAuditValue(false)).toBe("false");
    expect(formatAuditValue({ a: 1 })).toBe('{"a":1}');
  });

  it("labels fields and tables", () => {
    expect(humanizeField("department_name")).toBe("Department name");
    expect(auditTableLabel("user_roles")).toBe("User roles");
    expect(auditTableLabel("employees")).toBe("Employees");
  });
});

describe("auditEventsQuerySchema", () => {
  it("applies paging defaults and drops empty text", () => {
    const parsed = auditEventsQuerySchema.parse({ table_name: "  ", record_id: "" });
    expect(parsed).toMatchObject({ limit: 50, offset: 0 });
    expect(parsed.table_name).toBeUndefined();
    expect(parsed.record_id).toBeUndefined();
  });

  it("rejects unknown actions, bad ids and oversized pages", () => {
    expect(auditEventsQuerySchema.safeParse({ action: "drop" }).success).toBe(false);
    expect(auditEventsQuerySchema.safeParse({ actor_id: "nope" }).success).toBe(false);
    expect(auditEventsQuerySchema.safeParse({ limit: "500" }).success).toBe(false);
  });

  it("accepts ISO dates with an offset", () => {
    expect(auditEventsQuerySchema.safeParse({ date_from: "2026-12-05T00:00:00.000Z" }).success).toBe(true);
    expect(auditEventsQuerySchema.safeParse({ date_from: "05/12/2026" }).success).toBe(false);
  });
});
