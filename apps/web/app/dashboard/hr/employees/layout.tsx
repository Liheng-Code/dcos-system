"use client";

import { type ReactNode } from "react";
import { usePathname } from "next/navigation";

export default function EmployeesLayout({ children }: { children: ReactNode }) {
  // The detail list fills the screen and scrolls its own rows, so its headings and
  // filters stay in view. The other employee pages scroll as a whole.
  const fillsScreen = usePathname() === "/dashboard/hr/employees/list";
  return <div className={fillsScreen ? "flex min-h-0 flex-1 flex-col" : "space-y-5"}>{children}</div>;
}
