import {
  BookTemplate,
  Building2,
  Cog,
  FileClock,
  FileText,
  Database,
  Settings,
  KeyRound,
  Network,
  ShieldAlert,
  ShieldCheck,
  Users,
} from "lucide-react";
import type { ModuleManifest } from "@/lib/modules/types";

export const administrationModule: ModuleManifest = {
  key: "administration",
  mcodes: ["M00"],
  name: "Administration",
  rbacModules: ["admin_config"],
  // Never role-blocked by the route guard: the (isAdmin || isHr) sidebar gate
  // is the single source of truth for who enters these routes.
  roleGoverned: false,
  routePrefixes: ["/dashboard/administration", "/dashboard/settings"],
  sidebarGate: "admin_or_hr",
  navItems: [
    { href: "/dashboard/settings", label: "Settings", icon: Cog },
    { href: "/dashboard/administration/users", label: "User Management", icon: Users },
    { href: "/dashboard/administration/roles-permissions", label: "Roles & Permissions", icon: ShieldCheck },
    { href: "/dashboard/administration/departments", label: "Departments", icon: Building2 },
    { href: "/dashboard/administration/security", label: "Security", icon: ShieldAlert },
    { href: "/dashboard/administration/audit-logs", label: "Audit Logs", icon: FileClock },
    { href: "/dashboard/administration/license", label: "License", icon: KeyRound },
    { href: "/dashboard/administration/stakeholder-templates", label: "Stakeholder Templates", icon: FileText },
    { href: "/dashboard/administration/master-libraries", label: "Master Libraries", icon: BookTemplate },
    // Construction Work Library (core, formerly the Planning Activity Database). Released 2026-11-04 with Administration
    // ("all" in release.ts); the Planning and QS shortcuts share its nav key, so they count as released too, but stay
    // hidden while their own groups are in development.
    { href: "/dashboard/administration/work-library", label: "Work Library", icon: Network },
    { href: "/dashboard/administration/mdm", label: "Master Data Governance", icon: Database },
  ],
  hub: {
    title: "Administration",
    description: "Settings, stakeholders, and configuration",
    href: "/dashboard/settings",
    icon: Settings,
    gradient: "from-slate-600 to-slate-800",
    order: 12,
    adminOnly: true,
  },
};
