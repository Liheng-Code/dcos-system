// WP4 data access for the employee register (browser client, RLS applies).
// Everyone signed in reads the register; only HR adds or changes employees and reads personal details.
// The database issues the employee number (EMP-NNNN) and fills company_id, created_by and updated_by.

import { createClient } from "@/lib/supabase/client";
import type { EmployeePrivate, RegisterEmployee } from "./employee-register";

const db = () => createClient();

const EMPLOYEE_COLUMNS =
  "id, company_id, employee_no, legacy_employee_no, full_name, english_name, khmer_name, department_id, position_id, " +
  "manager_employee_id, employment_type, join_date, end_date, status, work_email, profile_id";

const PRIVATE_COLUMNS =
  "employee_id, gender, date_of_birth, nationality, phone, personal_email, current_address, national_id_number, " +
  "passport_number, tax_identification_number, emergency_contact_name, emergency_contact_phone";

// @table employees
export function listRegisterEmployees() {
  return db().from("employees").select(EMPLOYEE_COLUMNS).order("employee_no").returns<RegisterEmployee[]>();
}

// @table employees
export function insertRegisterEmployee(row: Partial<RegisterEmployee>) {
  return db().from("employees").insert(row).select(EMPLOYEE_COLUMNS).single<RegisterEmployee>();
}

// @table employees
export function updateRegisterEmployee(id: string, patch: Partial<RegisterEmployee>) {
  return db().from("employees").update(patch).eq("id", id);
}

// @table employee_private
/** Returns no row when the user is not HR and not the person themself (RLS). */
export function getEmployeePrivate(employeeId: string) {
  return db().from("employee_private").select(PRIVATE_COLUMNS).eq("employee_id", employeeId).maybeSingle<EmployeePrivate>();
}

// @table employee_private
export function upsertEmployeePrivate(row: Partial<EmployeePrivate> & { employee_id: string }) {
  return db().from("employee_private").upsert(row, { onConflict: "employee_id" });
}

/** True when the signed-in user is HR or an administrator (public.is_hr). */
export async function currentUserIsHr(): Promise<boolean> {
  const [manager, officer] = await Promise.all([db().rpc("is_hr"), db().rpc("is_hr_officer")]);
  return manager.data === true || officer.data === true;
}
