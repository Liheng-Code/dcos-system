"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { getUserPermissions, hasPermission, type UserPermissions } from "@/lib/permissions";

/**
 * Mirrors the server-side HR admin rule in lib/hr/auth.ts: a user may manage the
 * Employee Master when they hold configure access on one of the HR policy
 * actions (the HR role has this; internal levels such as L4 do not).
 */
export function useHrPermissions() {
  const [perms, setPerms] = useState<UserPermissions>({ roles: [], permissions: new Map() });
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    async function load() {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { setLoaded(true); return; }
      const up = await getUserPermissions(supabase, user.id, "hr");
      setPerms(up);
      setLoaded(true);
    }
    void load();
  }, []);

  const canAdmin =
    hasPermission(perms.permissions, "hr", "configure_policy", "configure") ||
    hasPermission(perms.permissions, "hr", "configure_holiday", "configure") ||
    hasPermission(perms.permissions, "hr", "adjust_balance", "configure") ||
    // SYSADMIN holds full Employee Master edit authority regardless of the configure bits.
    perms.roles.some((r) => r.code === "SYSADMIN");

  return { loaded, canAdmin };
}
