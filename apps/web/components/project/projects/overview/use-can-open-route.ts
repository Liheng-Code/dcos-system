"use client";

import { useCallback } from "react";
import { useModuleSettings } from "@/contexts/module-settings-context";
import { isRouteBlocked } from "@/lib/module-settings-service";

/**
 * Whether this user may open a module page: their role allows the module and it is on in Module Settings.
 * While the settings load nothing is hidden, as the route guard does. Never looks at tender or awarded status.
 */
export function useCanOpenRoute(): (href: string) => boolean {
  const { loading, permittedModuleKeys, permittedLoading, activeKeys, navItemSettings, navLoading } = useModuleSettings();
  return useCallback(
    (href: string) =>
      !isRouteBlocked(
        href.split("?")[0],
        permittedLoading ? undefined : permittedModuleKeys,
        loading || navLoading ? undefined : { activeModuleKeys: activeKeys, navItemSettings },
      ),
    [loading, permittedModuleKeys, permittedLoading, activeKeys, navItemSettings, navLoading],
  );
}
