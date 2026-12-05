// WP5 role assignments: types, form schema and list helpers. Pure functions only.
// Database rules: supabase/migrations/20261205123000_core_role_assignments.sql.

import { z } from "zod";

export const SCOPE_TYPES = ["company", "department", "project"] as const;
export type ScopeType = (typeof SCOPE_TYPES)[number];

export const SCOPE_LABELS: Record<ScopeType, string> = {
  company: "Company",
  department: "Department",
  project: "Project",
};

/** Roles that administer the system. They may never submit, approve or reject. */
export const NO_APPROVAL_ROLES = ["SYSADMIN"] as const;
export const APPROVAL_FIELDS = ["submit", "approve", "reject"] as const;

export function roleCannotApprove(roleCode: string | null | undefined): boolean {
  return !!roleCode && (NO_APPROVAL_ROLES as readonly string[]).includes(roleCode);
}

export interface RoleAssignment {
  id: string;
  company_id: string;
  user_id: string;
  role_code: string;
  scope_type: ScopeType;
  department_id: string | null;
  project_id: string | null;
  valid_from: string;
  valid_to: string | null;
  revoked_at: string | null;
  granted_by: string | null;
  reason: string | null;
  source: "manual" | "user_roles" | "backfill";
}

export type AssignmentStatus = "active" | "future" | "ended" | "revoked";

export const ASSIGNMENT_STATUS_LABELS: Record<AssignmentStatus, string> = {
  active: "Active",
  future: "Starts later",
  ended: "Ended",
  revoked: "Revoked",
};

/** Today as YYYY-MM-DD in Cambodia time (UTC+7, no daylight saving), matching public.dcos_today(). */
export function cambodiaToday(now: Date = new Date()): string {
  return new Date(now.getTime() + 7 * 3600 * 1000).toISOString().slice(0, 10);
}

/** Same rule as the database: valid when valid_from <= today <= valid_to and not revoked. */
export function assignmentStatus(a: Pick<RoleAssignment, "valid_from" | "valid_to" | "revoked_at">, today: string): AssignmentStatus {
  if (a.revoked_at) return "revoked";
  if (a.valid_from > today) return "future";
  if (a.valid_to && a.valid_to < today) return "ended";
  return "active";
}

const optionalDate = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : v))
  .refine((v) => v === null || /^\d{4}-\d{2}-\d{2}$/.test(v), { message: "Dates are YYYY-MM-DD" });

export const assignmentFormSchema = z
  .object({
    user_id: z.string().min(1, "Choose a person"),
    role_code: z.string().min(1, "Choose a role"),
    scope_type: z.enum(SCOPE_TYPES),
    department_id: z.string().trim(),
    project_id: z.string().trim(),
    valid_from: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "Start date is YYYY-MM-DD"),
    valid_to: optionalDate,
    reason: z.string().trim().max(500).transform((v) => (v === "" ? null : v)),
  })
  .superRefine((v, ctx) => {
    if (v.scope_type === "department" && !v.department_id) {
      ctx.addIssue({ code: "custom", path: ["department_id"], message: "Choose the department" });
    }
    if (v.scope_type === "project" && !v.project_id) {
      ctx.addIssue({ code: "custom", path: ["project_id"], message: "Choose the project" });
    }
    if (v.valid_to && v.valid_to < v.valid_from) {
      ctx.addIssue({ code: "custom", path: ["valid_to"], message: "End date is before the start date" });
    }
  })
  .transform((v) => ({
    ...v,
    department_id: v.scope_type === "department" ? v.department_id : null,
    project_id: v.scope_type === "project" ? v.project_id : null,
  }));

export type AssignmentFormValues = z.output<typeof assignmentFormSchema>;

export interface AssignmentFilter {
  search: string;
  roleCode: string | "all";
  scope: ScopeType | "all";
  showEnded: boolean;
}

/** Filter by person text (name or email via the lookup), role, scope and whether ended ones show. */
export function filterAssignments(
  rows: RoleAssignment[],
  f: AssignmentFilter,
  today: string,
  personText: (userId: string) => string,
): RoleAssignment[] {
  const q = f.search.trim().toLowerCase();
  return rows.filter((a) => {
    if (!f.showEnded && ["ended", "revoked"].includes(assignmentStatus(a, today))) return false;
    if (f.roleCode !== "all" && a.role_code !== f.roleCode) return false;
    if (f.scope !== "all" && a.scope_type !== f.scope) return false;
    if (!q) return true;
    return personText(a.user_id).toLowerCase().includes(q) || a.role_code.toLowerCase().includes(q);
  });
}

/** Ending an assignment: if it has not started yet or started today, revoke it now; otherwise end it yesterday. */
export function endPatch(a: Pick<RoleAssignment, "valid_from">, today: string, now: Date = new Date()) {
  if (a.valid_from >= today) return { revoked_at: now.toISOString() };
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return { valid_to: d.toISOString().slice(0, 10) };
}
