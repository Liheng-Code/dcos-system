// Module manifest contract. One manifest per business module (see ./manifests)
// is the single source of truth for what the platform shell needs to know about
// it: its module_settings key, its RBAC codes, the routes it owns, and how it
// appears in the sidebar and the module hub. The shell (sidebar, module hub,
// route guard, permitted-modules hook) reads everything from ./registry.

import type { LucideIcon } from "lucide-react";
import type { FeatureStatus, ModuleNavGroup } from "@/lib/module-nav";

// A leaf link rendered directly under the module heading (Project and
// Administration use these instead of nav groups).
// Module codes M00-M15 from the Construction-DCOS master instruction v1.3, section 4.
export const MCODES = {
  M00: "Organization & Governance",
  M01: "Business Development",
  M02: "Tender Management",
  M03: "Portfolio Management",
  M04: "Project Management",
  M05: "Planning & Scheduling",
  M06: "Engineering & Technical",
  M07: "Procurement",
  M08: "QS & Commercial",
  M09: "Construction Operations",
  M10: "QA/QC & EHS",
  M11: "Finance & Accounting",
  M12: "HR & Administration",
  M13: "Document Management",
  M14: "AI Management",
  M15: "Knowledge Management",
} as const;
export type MCode = keyof typeof MCODES;

export interface ModuleNavLeaf {
  href: string;
  label: string;
  icon: LucideIcon;
  exact?: boolean;
  status?: FeatureStatus;
}

export interface ModuleHubCard {
  title: string;
  description: string;
  href: string;
  // Entry point used while a tender project is selected.
  precontractHref?: string;
  icon: LucideIcon;
  /** Icon tile background class. DCOS Design System: modules are categories,
   *  not status, so every module uses the neutral tile (bg-surface-sunken). */
  gradient: string;
  // Position on the module hub (it differs from the sidebar order).
  order: number;
  // Only users with profiles.role = "admin" see the card.
  adminOnly?: boolean;
}

export interface ModuleManifest {
  // Matches public.module_settings.module_key.
  key: string;
  // Construction-DCOS master instruction module codes (M00-M15) this module
  // implements. Labels only: the module key above stays the identifier.
  // See docs/00-System/00-18-ADR-001-Construction-DCOS-Deployment-and-v1.0.md.
  mcodes: MCode[];
  // Sidebar heading.
  name: string;
  // public.role_permissions.module codes that govern this module. Empty means
  // no RBAC code governs it and it is always treated as permitted.
  rbacModules: string[];
  // Whether the dashboard route guard applies to this module's routes at all (the
  // module toggle, the feature toggles and the role check). False only for
  // Administration, which must stay reachable so the toggles can be undone.
  roleGoverned: boolean;
  // Route prefixes the dashboard route guard attributes to this module.
  routePrefixes: string[];
  // "admin_or_hr": the sidebar section is gated by (isAdmin || isHr) and the
  // global module toggle, not by the role-permission check.
  sidebarGate?: "admin_or_hr";
  // Sidebar shows one item per group; the module header shows the group's pages as tabs.
  navGroups?: ModuleNavGroup[];
  // Icon per nav group key. A group with no icon is not rendered in the sidebar.
  groupIcons?: Record<string, LucideIcon>;
  navItems?: ModuleNavLeaf[];
  hub: ModuleHubCard;
}
