// Personal fields of a profile are closed to ordinary reads (migration 20261210210000):
// select PROFILE_OPEN_COLUMNS, and add the private ones with readProfilePrivate.
import type { SupabaseClient } from "@supabase/supabase-js";

/** Every column of profiles that any signed-in user may read. */
export const PROFILE_OPEN_COLUMNS = [
  "id", "full_name", "email", "role", "avatar_url", "created_at", "updated_at", "employee_id", "job_title",
  "department", "level", "report_to", "status", "team_id", "position_id", "grade", "employment_type", "join_date",
  "gender", "nationality", "phone", "suspended_reason", "first_login_at", "last_login_at", "user_code",
  "password_changed_at", "notification_preferences", "work_location", "probation_status", "probation_end_date",
  "probation_start_date", "confirmation_date", "confirmed_by", "khmer_name", "english_name", "contract_start_date",
  "contract_end_date", "seniority_start_date", "labor_category", "employment_category", "company", "division",
  "section", "cost_center", "leave_group", "payroll_group", "attendance_site", "shift_group", "rfid_card",
  "fingerprint_id", "face_recognition_id", "door_access_group", "parking_access", "shirt_size", "pant_size",
  "safety_shoe_size", "helmet_size", "vest_size", "last_status_change_at", "last_status_change_by", "company_id",
  "telegram_user_id", "department_id", "account_status",
].join(", ");

/** The private fields, or null when the signed-in user may not see them. Throws if the read fails. */
export async function readProfilePrivate(supabase: SupabaseClient, id: string): Promise<Record<string, string | null> | null> {
  const { data, error } = await supabase.rpc("profile_private", { p_id: id });
  // Reported, not swallowed: a form filled with blanks would erase the stored values on save.
  if (error) throw new Error(error.message);
  return (data as Record<string, string | null> | null) ?? null;
}
