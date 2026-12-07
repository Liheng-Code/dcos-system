import { Clock, Users } from "lucide-react";
import { HR_GROUPS } from "@/lib/hr/hr-nav";
import type { ModuleManifest } from "@/lib/modules/types";

export const hrModule: ModuleManifest = {
  key: "hr",
  mcodes: ["M12"],
  name: "HR management",
  rbacModules: ["hr"],
  roleGoverned: true,
  routePrefixes: ["/dashboard/hr"],
  navGroups: HR_GROUPS,
  groupIcons: {
    workforce: Users,
    time_payroll: Clock,
  },
  hub: {
    title: "HR management",
    description: "Employee master, attendance, E-leave, OT management, payroll, employee asset",
    href: "/dashboard/hr",
    icon: Users,
    gradient: "bg-surface-sunken",
    order: 9,
  },
};
