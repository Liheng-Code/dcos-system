"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { useHrPermissions } from "@/hooks/use-hr-permissions";
import { BookUser, LayoutDashboard, ListChecks, Tags } from "lucide-react";

const TABS = [
  { href: "/dashboard/hr/employees", label: "Dashboard", icon: LayoutDashboard, adminOnly: false },
  { href: "/dashboard/hr/employees/list", label: "Detail list", icon: ListChecks, adminOnly: false },
  { href: "/dashboard/hr/employees/classify", label: "Classify", icon: Tags, adminOnly: true },
  { href: "/dashboard/hr/employees/register", label: "Register", icon: BookUser, adminOnly: false },
];

export function EmployeesTabs() {
  const pathname = usePathname();
  const { loaded, canAdmin } = useHrPermissions();
  const visibleTabs = TABS.filter((tab) => !tab.adminOnly || (loaded && canAdmin));

  return (
    <div className="inline-flex items-center rounded-lg border bg-muted/40 p-1 shadow-ds-1">
      {visibleTabs.map((tab) => {
        const isActive = pathname === tab.href;
        const Icon = tab.icon;
        return (
          <Link
            key={tab.href}
            href={tab.href}
            className={cn(
              "inline-flex items-center gap-2 rounded-md px-4 py-2 text-sm font-medium transition-all",
              isActive
                ? "bg-primary text-primary-foreground shadow-ds-1"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Icon className="h-4 w-4" />
            {tab.label}
          </Link>
        );
      })}
    </div>
  );
}
