// WP5 data access for role assignments (browser client, RLS applies).
// Everyone reads their own assignments; holders of admin_config.assign_roles read and change all of them.
// The database fills company_id, granted_by, revoked_by and the audit fields, and keeps user_roles in step.

import { createClient } from "@/lib/supabase/client";
import type { RoleAssignment } from "./role-assignments";

const db = () => createClient();

const COLUMNS =
  "id, company_id, user_id, role_code, scope_type, department_id, project_id, valid_from, valid_to, revoked_at, granted_by, reason, source";

// @table role_assignments
export function listRoleAssignments() {
  return db().from("role_assignments").select(COLUMNS).order("valid_from", { ascending: false }).returns<RoleAssignment[]>();
}

// @table role_assignments
export function insertRoleAssignment(row: Partial<RoleAssignment>) {
  return db().from("role_assignments").insert(row).select(COLUMNS).single<RoleAssignment>();
}

// @table role_assignments
/** Only valid_from, valid_to, revoked_at and reason can change; the database refuses anything else. */
export function updateRoleAssignment(id: string, patch: Partial<Pick<RoleAssignment, "valid_from" | "valid_to" | "revoked_at" | "reason">>) {
  return db().from("role_assignments").update(patch).eq("id", id);
}

// @table profiles
export function listAssignablePeople() {
  return db().from("profiles").select("id, full_name, email, status").order("full_name").returns<
    { id: string; full_name: string | null; email: string | null; status: string | null }[]
  >();
}

// @table projects
export function listAssignableProjects() {
  return db().from("projects").select("id, project_code, project_name").order("project_code").returns<
    { id: string; project_code: string | null; project_name: string | null }[]
  >();
}

// @table departments
export function listAssignableDepartments() {
  return db().from("departments").select("id, department_code, department_name, is_active").order("department_code").returns<
    { id: string; department_code: string; department_name: string; is_active: boolean }[]
  >();
}

// @table roles
export function listAssignableRoles() {
  return db().from("roles").select("code, name, type").order("code").returns<{ code: string; name: string; type: string }[]>();
}

/** True when the signed-in user may give and end role assignments (admin_config.assign_roles, configure). */
export async function currentUserCanAssignRoles(): Promise<boolean> {
  const { data, error } = await db().rpc("has_permission", {
    p_module: "admin_config",
    p_action: "assign_roles",
    p_field: "configure",
  });
  return !error && data === true;
}
