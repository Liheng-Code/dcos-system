// Who may do HR work on the server, decided from assigned roles. Never from profiles.level, which
// is a job label. Pass the signed-in client: the database checks read auth.uid().
import type { SupabaseClient } from "@supabase/supabase-js";
import { NO_PAYROLL_ACCESS, type PayrollAccess } from "@/lib/hr/payroll-access";

/** HR Manager or system administrator (database: is_hr_admin). */
export async function isHrAdmin(userClient: SupabaseClient): Promise<boolean> {
  const { data } = await userClient.rpc("is_hr_admin");
  return data === true;
}

/** HR administrators and HR officers. */
export async function isHrStaff(userClient: SupabaseClient, userId: string): Promise<boolean> {
  if (await isHrAdmin(userClient)) return true;
  const { data } = await userClient.from("user_roles").select("role_code").eq("user_id", userId).eq("role_code", "HR");
  return (data?.length ?? 0) > 0;
}

/** Holds the payroll preparing or finance duty (database: payroll_access). */
export async function hasPayrollDuty(userClient: SupabaseClient): Promise<boolean> {
  const { data } = await userClient.rpc("payroll_access");
  const access = (data as PayrollAccess | null) ?? NO_PAYROLL_ACCESS;
  return access.manage || access.finance;
}
