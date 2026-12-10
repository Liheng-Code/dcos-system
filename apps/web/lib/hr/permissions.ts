import type { SupabaseClient } from "@supabase/supabase-js"

export interface HrPermissions {
  canAdmin: boolean
  isApprover: boolean
  /** HR administrators and HR officers read company-wide attendance reports. */
  canViewAttendanceReports: boolean
}

interface NestedRole {
  code: string
  name: string
  level: number | null
  type: string
}

interface UserRoleRow {
  role_code: string
  // PostgREST returns the embedded many-to-one as an object, but the generated
  // types model it as an array — accept both shapes.
  roles: NestedRole | NestedRole[] | null
}

export async function checkHrPermissions(
  supabase: SupabaseClient,
  userId: string,
): Promise<HrPermissions> {
  const [profileRes, roleRes, configRes, requestRes] = await Promise.all([
    supabase.from("profiles").select("role").eq("id", userId).single(),
    supabase.from("user_roles")
      .select("role_code, roles(code, name, level, type)")
      .eq("user_id", userId),
    supabase.from("leave_approver_config")
      .select("id")
      .eq("approver_id", userId)
      .limit(1),
    supabase.from("leave_requests")
      .select("id")
      .or(`approver_1_id.eq."${userId}",approver_2_id.eq."${userId}"`)
      .limit(1),
  ] as const);

  const allRoles = (roleRes.data ?? []) as unknown as UserRoleRow[];

  // canAdmin: legacy admin profile flag, HR_Manager/admin RBAC role, or SYSADMIN
  const isProfileAdmin = profileRes.data?.role === "admin";
  const hasAdminRole = allRoles.some((r) => r.role_code === "admin");
  const hasHrManagerRole = allRoles.some((r) => r.role_code === "HR_Manager");
  // System Administrator holds full Employee Master edit authority (DB: is_hr() inherits is_admin()).
  const hasSysAdminRole = allRoles.some((r) => r.role_code === "SYSADMIN");
  const canAdmin = isProfileAdmin || hasAdminRole || hasHrManagerRole || hasSysAdminRole;

  // isApprover: canAdmin OR holds a supervisory internal level (L1-L5)
  //             OR manually configured in leave_approver_config
  //             OR has been assigned as approver on past leave requests
  const internalRoles = allRoles
    .map((r) => (Array.isArray(r.roles) ? r.roles[0] : r.roles))
    .filter((r): r is NestedRole => r != null && r.type === "internal_level" && r.level != null)
    .map((r) => r.level as number);
  const hasSupervisoryRole = internalRoles.some((level) => level >= 1 && level <= 5);

  const hasConfigEntry = (configRes.data?.length ?? 0) > 0;
  const hasRequestHistory = (requestRes.data?.length ?? 0) > 0;

  const isApprover = canAdmin || hasSupervisoryRole || hasConfigEntry || hasRequestHistory;

  const canViewAttendanceReports = canAdmin || allRoles.some((r) => r.role_code === "HR");

  return { canAdmin, isApprover, canViewAttendanceReports };
}
