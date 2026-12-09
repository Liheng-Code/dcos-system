"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { getUserPermissions, hasPermission, type UserPermissions } from "@/lib/permissions";

export function useTenderPermissions() {
  const [perms, setPerms] = useState<UserPermissions>({ roles: [], permissions: new Map() });
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    async function load() {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { setLoaded(true); return; }
      const up = await getUserPermissions(supabase, user.id, "tender");
      setPerms(up);
      setLoaded(true);
    }
    void load();
  }, []);

  function can(action: string, field: "view" | "can_create" | "edit" | "delete" | "submit" | "approve" | "reject" | "export" | "configure" | "transmit"): boolean {
    return hasPermission(perms.permissions, "tender", action, field);
  }

  // Screens ask permission codes only (QS RBAC R10); who approves a step comes from the
  // project's approval chain (lib/qs/approval-chains.ts), never from role lists here.
  return { loaded, can };
}
