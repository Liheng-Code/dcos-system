"use client";

import { ThemeProvider as NextThemesProvider } from "next-themes";

/**
 * DCOS Design System themes. Dark is the DCOS default (owner decision
 * 2026-12-07; the artifact's own default is Light). Each user can switch to
 * Light from the user menu; the choice is remembered in the browser
 * ("dcos-theme", same key as the system's UI kits). Sets both data-theme
 * (system convention) and class="dark" (Tailwind dark: variant) on <html>.
 * No "system" mode.
 */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  return (
    <NextThemesProvider
      attribute={["data-theme", "class"]}
      defaultTheme="dark"
      themes={["light", "dark"]}
      enableSystem={false}
      storageKey="dcos-theme"
      disableTransitionOnChange
    >
      {children}
    </NextThemesProvider>
  );
}
