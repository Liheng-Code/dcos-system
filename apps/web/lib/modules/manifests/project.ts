import { LayoutDashboard, HardHat, FolderTree, UserCheck, ListChecks, Network } from "lucide-react";
import type { ModuleManifest } from "@/lib/modules/types";

export const projectModule: ModuleManifest = {
  key: "project",
  mcodes: ["M04"],
  name: "Project",
  rbacModules: ["task_management"],
  roleGoverned: true,
  routePrefixes: [
    "/dashboard/projects",
    "/dashboard/wbs",
    "/dashboard/tasks",
    "/dashboard/my-tasks",
    "/dashboard/department",
  ],
  navItems: [
    { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, exact: true },
    { href: "/dashboard/projects", label: "Projects", icon: HardHat },
    { href: "/dashboard/wbs", label: "WBS", icon: FolderTree },
    { href: "/dashboard/my-tasks", label: "My tasks", icon: UserCheck },
    { href: "/dashboard/tasks", label: "Tasks", icon: ListChecks },
    { href: "/dashboard/department", label: "Department", icon: Network },
  ],
  hub: {
    title: "Project",
    description: "Dashboard, projects, WBS, and task management",
    href: "/dashboard",
    icon: LayoutDashboard,
    gradient: "bg-surface-sunken",
    order: 1,
  },
};
