import { z } from "zod";

// WP1 central audit log (public.audit_events, migration 20261205094449_core_audit_events.sql).
// Pure types, query schema and display helpers, shared by the API route and the Administration screen.

export const AUDIT_ACTIONS = ["insert", "update", "delete", "submit", "approve", "reject", "assign", "export"] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export const AUDIT_ACTOR_TYPES = ["user", "system", "ai"] as const;
export type AuditActorType = (typeof AUDIT_ACTOR_TYPES)[number];

/** Tables the migration attaches the audit trigger to, with a readable label. Later work packages add theirs. */
export const AUDITED_TABLES: Readonly<Record<string, string>> = {
  companies: "Companies",
  departments: "Departments",
  positions: "Positions",
  teams: "Teams",
  reporting_structure: "Reporting structure",
  profiles: "People (profiles)",
  roles: "Roles",
  role_permissions: "Role permissions",
  user_roles: "User roles",
  approval_thresholds: "Approval thresholds",
  projects: "Projects",
  project_members: "Project members",
  stakeholders: "Stakeholders",
  reference_lists: "Reference lists",
  numbering_rules: "Numbering rules",
  employees: "Employees",
  employee_private: "Employee personal details",
  role_assignments: "Role assignments",
};

export const AUDIT_ACTION_LABELS: Readonly<Record<AuditAction, string>> = {
  insert: "Created",
  update: "Changed",
  delete: "Deleted",
  submit: "Submitted",
  approve: "Approved",
  reject: "Rejected",
  assign: "Assigned",
  export: "Exported",
};

export type AuditValues = Record<string, unknown>;

export interface AuditEvent {
  id: string;
  occurred_at: string;
  transaction_id: number;
  company_id: string | null;
  actor_id: string | null;
  actor_type: AuditActorType;
  on_behalf_of: string | null;
  table_schema: string;
  table_name: string;
  record_id: string | null;
  action: AuditAction;
  old_values: AuditValues | null;
  new_values: AuditValues | null;
  changed_fields: string[] | null;
  project_id: string | null;
  request_id: string | null;
  reason: string | null;
  actor_name: string | null;
  on_behalf_of_name: string | null;
  project_code: string | null;
}

export interface AuditEventsPage {
  events: AuditEvent[];
  total: number;
}

const optionalText = z
  .string()
  .trim()
  .max(200)
  .optional()
  .transform((v) => (v ? v : undefined));

export const auditEventsQuerySchema = z.object({
  table_name: optionalText,
  action: z.enum(AUDIT_ACTIONS).optional(),
  actor_type: z.enum(AUDIT_ACTOR_TYPES).optional(),
  actor_id: z.uuid().optional(),
  project_id: z.uuid().optional(),
  record_id: optionalText,
  date_from: z.iso.datetime({ offset: true }).optional(),
  date_to: z.iso.datetime({ offset: true }).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

export type AuditEventsQuery = z.infer<typeof auditEventsQuerySchema>;

export interface AuditFieldChange {
  field: string;
  before: unknown;
  after: unknown;
}

/** Columns that are noise in a change list (keys and bookkeeping). */
const HIDDEN_FIELDS = new Set(["id", "created_at", "updated_at", "created_by", "updated_by"]);

/**
 * The field-level changes an event describes: for an update, the changed fields; for a create, every field set;
 * for a delete, every field the row had. Bookkeeping columns are left out.
 */
export function auditFieldChanges(event: Pick<AuditEvent, "action" | "old_values" | "new_values" | "changed_fields">): AuditFieldChange[] {
  const before = event.old_values ?? {};
  const after = event.new_values ?? {};
  let fields: string[];
  if (event.action === "update") {
    fields = event.changed_fields ?? Object.keys(after).filter((k) => !sameValue(before[k], after[k]));
  } else if (event.action === "delete") {
    fields = Object.keys(before).filter((k) => before[k] !== null);
  } else {
    fields = Object.keys(after).filter((k) => after[k] !== null);
  }
  return fields
    .filter((f) => !HIDDEN_FIELDS.has(f))
    .sort()
    .map((field) => ({ field, before: before[field] ?? null, after: after[field] ?? null }));
}

function sameValue(a: unknown, b: unknown): boolean {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

/** One-line display text for a stored value. */
export function formatAuditValue(value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "string") return value === "" ? '""' : value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return JSON.stringify(value);
}

/** "department_name" → "Department name". */
export function humanizeField(field: string): string {
  const text = field.replace(/_/g, " ").trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function auditTableLabel(table: string): string {
  return AUDITED_TABLES[table] ?? humanizeField(table);
}
