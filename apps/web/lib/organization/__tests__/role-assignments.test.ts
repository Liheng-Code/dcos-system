import { describe, expect, it } from "vitest";
import {
  assignmentFormSchema,
  assignmentStatus,
  cambodiaToday,
  endPatch,
  filterAssignments,
  roleCannotApprove,
  type RoleAssignment,
} from "../role-assignments";

const ra = (over: Partial<RoleAssignment>): RoleAssignment => ({
  id: "x",
  company_id: "c",
  user_id: "u1",
  role_code: "QS",
  scope_type: "company",
  department_id: null,
  project_id: null,
  valid_from: "2026-01-01",
  valid_to: null,
  revoked_at: null,
  granted_by: null,
  reason: null,
  source: "manual",
  ...over,
});

const TODAY = "2026-12-05";

describe("cambodiaToday", () => {
  it("is UTC+7", () => {
    expect(cambodiaToday(new Date("2026-12-04T16:59:00Z"))).toBe("2026-12-04");
    expect(cambodiaToday(new Date("2026-12-04T17:00:00Z"))).toBe("2026-12-05");
  });
});

describe("assignmentStatus", () => {
  it("follows the database rule", () => {
    expect(assignmentStatus(ra({}), TODAY)).toBe("active");
    expect(assignmentStatus(ra({ valid_to: TODAY }), TODAY)).toBe("active");
    expect(assignmentStatus(ra({ valid_to: "2026-12-04" }), TODAY)).toBe("ended");
    expect(assignmentStatus(ra({ valid_from: "2026-12-06" }), TODAY)).toBe("future");
    expect(assignmentStatus(ra({ revoked_at: "2026-12-05T01:00:00Z" }), TODAY)).toBe("revoked");
  });
});

describe("assignmentFormSchema", () => {
  const base = { user_id: "u", role_code: "QS", scope_type: "company", department_id: "", project_id: "", valid_from: TODAY, valid_to: "", reason: "" };
  it("clears targets that do not belong to the scope", () => {
    const r = assignmentFormSchema.parse({ ...base, project_id: "p1" });
    expect(r.project_id).toBeNull();
    expect(r.valid_to).toBeNull();
    expect(r.reason).toBeNull();
  });
  it("needs the project or department for that scope", () => {
    expect(assignmentFormSchema.safeParse({ ...base, scope_type: "project" }).success).toBe(false);
    expect(assignmentFormSchema.safeParse({ ...base, scope_type: "department" }).success).toBe(false);
    expect(assignmentFormSchema.parse({ ...base, scope_type: "project", project_id: "p1" }).project_id).toBe("p1");
  });
  it("refuses an end before the start", () => {
    expect(assignmentFormSchema.safeParse({ ...base, valid_to: "2026-12-01" }).success).toBe(false);
  });
});

describe("filterAssignments", () => {
  const rows = [
    ra({ id: "1", user_id: "u1" }),
    ra({ id: "2", user_id: "u2", role_code: "PE", scope_type: "project", project_id: "p" }),
    ra({ id: "3", user_id: "u1", valid_to: "2026-01-31" }),
  ];
  const names = (id: string) => (id === "u1" ? "Sok Dara" : "Lim Vanna");
  const f = { search: "", roleCode: "all", scope: "all", showEnded: false } as const;
  it("hides ended unless asked", () => {
    expect(filterAssignments(rows, f, TODAY, names).map((r) => r.id)).toEqual(["1", "2"]);
    expect(filterAssignments(rows, { ...f, showEnded: true }, TODAY, names)).toHaveLength(3);
  });
  it("filters by person, role and scope", () => {
    expect(filterAssignments(rows, { ...f, search: "vanna" }, TODAY, names).map((r) => r.id)).toEqual(["2"]);
    expect(filterAssignments(rows, { ...f, roleCode: "QS" }, TODAY, names).map((r) => r.id)).toEqual(["1"]);
    expect(filterAssignments(rows, { ...f, scope: "project" }, TODAY, names).map((r) => r.id)).toEqual(["2"]);
  });
});

describe("endPatch", () => {
  it("ends yesterday when the assignment started before today", () => {
    expect(endPatch({ valid_from: "2026-01-01" }, TODAY)).toEqual({ valid_to: "2026-12-04" });
  });
  it("revokes when it starts today or later", () => {
    const now = new Date("2026-12-05T03:00:00Z");
    expect(endPatch({ valid_from: TODAY }, TODAY, now)).toEqual({ revoked_at: now.toISOString() });
  });
});

describe("roleCannotApprove", () => {
  it("is only the System Administrator", () => {
    expect(roleCannotApprove("SYSADMIN")).toBe(true);
    expect(roleCannotApprove("L1")).toBe(false);
    expect(roleCannotApprove(null)).toBe(false);
  });
});
