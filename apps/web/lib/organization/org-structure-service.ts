// WP3 data access for departments and positions (browser client, RLS applies).
// Everyone signed in can read them; HR Manager and admin can change them (existing policies, WP5 scopes them).
// The database fills company_id, created_by and updated_by.

import { createClient } from "@/lib/supabase/client";
import type { OrgDepartment, OrgPosition } from "./org-structure";

const db = () => createClient();

const DEPARTMENT_COLUMNS =
  "id, company_id, department_code, department_name, description, parent_id, department_head, head_position_id, mcodes, is_active, sort_order";
const POSITION_COLUMNS =
  "id, company_id, department_id, position_code, position_name, description, grade, authority_level, reports_to_position_id, is_active, sort_order";

// @table departments
export function listOrgDepartments() {
  return db().from("departments").select(DEPARTMENT_COLUMNS).order("sort_order").order("department_code").returns<OrgDepartment[]>();
}

// @table departments
export function insertOrgDepartment(row: Partial<OrgDepartment>) {
  return db().from("departments").insert(row);
}

// @table departments
export function updateOrgDepartment(id: string, patch: Partial<OrgDepartment>) {
  return db().from("departments").update(patch).eq("id", id);
}

// @table departments
export function deleteOrgDepartment(id: string) {
  return db().from("departments").delete().eq("id", id);
}

// @table positions
export function listOrgPositions() {
  return db().from("positions").select(POSITION_COLUMNS).order("sort_order").order("position_code").returns<OrgPosition[]>();
}

// @table positions
export function insertOrgPosition(row: Partial<OrgPosition>) {
  return db().from("positions").insert(row);
}

// @table positions
export function updateOrgPosition(id: string, patch: Partial<OrgPosition>) {
  return db().from("positions").update(patch).eq("id", id);
}

// @table positions
export function deleteOrgPosition(id: string) {
  return db().from("positions").delete().eq("id", id);
}

// @table profiles
/** Who sits where: one query for the staff counts per department and position, and the head pickers. */
export function listOrgPeople() {
  return db()
    .from("profiles")
    .select("id, full_name, department_id, position_id")
    .order("full_name")
    .returns<{ id: string; full_name: string | null; department_id: string | null; position_id: string | null }[]>();
}
