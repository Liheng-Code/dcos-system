"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

/**
 * Asked of the database, which enforces the same rules:
 * canAdmin — HR staff (HR Manager, system administrator or HR officer): the employee records.
 * isManager — HR Manager or system administrator: reporting lines, status, level, organization.
 */
export function useHrPermissions() {
  const [state, setState] = useState({ loaded: false, canAdmin: false, isManager: false });

  useEffect(() => {
    const supabase = createClient();
    void Promise.all([supabase.rpc("is_hr_admin"), supabase.rpc("is_hr_officer")]).then(([admin, officer]) => {
      const isManager = admin.data === true;
      setState({ loaded: true, isManager, canAdmin: isManager || officer.data === true });
    });
  }, []);

  return state;
}
