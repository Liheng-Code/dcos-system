import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Role-code set that grants HR/Admin-equivalent authority for account-lifecycle actions.
 *
 * Reproduced verbatim from `apps/web/app/api/hr/employees/[id]/route.ts`'s `HR_ROLE_CODES`
 * (per `00-Master.md` §7.2 — "admin" and "HR_Manager" are treated as an equivalent-authority
 * set for this module's purposes, mirroring the `public.is_hr()` SQL helper). Every admin-check
 * in this module (`ACCOUNT_STATUS_ACTIONS`, invite, force-reset, list, dashboard summary) must
 * union both `profiles.role` (legacy single-value column) and `user_roles.role_code` (the real
 * RBAC join table) — do not check only one, or a user who holds only an RBAC role_code (no
 * legacy `profiles.role`) would be silently locked out.
 *
 * SYSADMIN (System Administrator) is included: it has full Employee Master edit authority in
 * the database (see 20261209160000_promote_sysadmin_employee_master.sql, where public.is_hr()
 * inherits public.is_admin()). A company-scoped SYSADMIN role_assignment is honoured even when
 * it has not yet been mirrored into user_roles.
 */
export const HR_ROLE_CODES = new Set(["HR_Manager", "admin", "SYSADMIN"]);

/** Today in the company time zone, as the database sees it (dcos_today()): Asia/Phnom_Penh, YYYY-MM-DD. */
export function companyToday(now: Date = new Date()): string {
  return now.toLocaleDateString("en-CA", { timeZone: "Asia/Phnom_Penh" });
}

export interface RoleAssignmentWindow {
  valid_from: string | null;
  valid_to: string | null;
}

/**
 * True when at least one assignment is in force today: it has started and has not ended. This is the same
 * window public.is_admin() applies, so an expired or not-yet-started SYSADMIN assignment gives no authority
 * in the app either (revoked ones are filtered out by the query). Dates are YYYY-MM-DD, so string order works.
 */
export function hasCurrentAssignment(rows: RoleAssignmentWindow[], today: string): boolean {
  return rows.some((r) => (r.valid_from == null || r.valid_from <= today) && (r.valid_to == null || r.valid_to >= today));
}

export interface ActorContext {
  profile: { id: string; role: string } | null;
  /** True if the actor has Admin-or-HR equivalent authority (see HR_ROLE_CODES above). */
  isHr: boolean;
}

/**
 * Resolves the acting user's authorization context for USR account-lifecycle endpoints.
 *
 * Mirrors `getActorContext()` in `apps/web/app/api/hr/employees/[id]/route.ts` exactly —
 * unions `profiles.role` with `user_roles.role_code` before checking membership in
 * `HR_ROLE_CODES`. Extracted here so the new `/api/admin/users/*` and `/api/auth/*` routes
 * (which are not part of the HR employees resource) can reuse the identical scaffolding
 * without duplicating it.
 */
export async function getActorContext(
  supabase: SupabaseClient,
  userId: string,
): Promise<ActorContext> {
  const [{ data: profile }, { data: roles }, { data: sysadminAssignments }] = await Promise.all([
    supabase.from("profiles").select("id, role").eq("id", userId).maybeSingle(),
    supabase.from("user_roles").select("role_code").eq("user_id", userId),
    supabase
      .from("role_assignments")
      .select("valid_from, valid_to")
      .eq("user_id", userId)
      .eq("role_code", "SYSADMIN")
      .eq("scope_type", "company")
      .is("revoked_at", null),
  ]);

  const roleCodes = new Set<string>(
    ((roles ?? []) as { role_code: string }[]).map((row) => row.role_code),
  );
  if (profile?.role) roleCodes.add(profile.role as string);
  // The DB helper (is_admin) also accepts a company-scoped SYSADMIN role_assignment even before
  // it is mirrored into user_roles; mirror that here (including the valid_from / valid_to window) so the
  // server gate matches the RLS.
  if (hasCurrentAssignment((sysadminAssignments ?? []) as RoleAssignmentWindow[], companyToday())) roleCodes.add("SYSADMIN");

  return {
    profile: profile as { id: string; role: string } | null,
    isHr: [...roleCodes].some((role) => HR_ROLE_CODES.has(role)),
  };
}
