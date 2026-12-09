"use client";

import { Loader2 } from "lucide-react";
import { useAdminOrHrGuard } from "@/hooks/use-admin-or-hr-guard";
import { OrganizationPage } from "@/components/administration/organization/organization-page";

// 02-USR Phase 4 — USR-07 Departments CRUD (06-UI-UX-Design.md).
// WP3 (Construction-DCOS v1.0): organisation chart, departments and positions with reporting lines.
export default function AdministrationDepartmentsPage() {
  const { checking } = useAdminOrHrGuard();

  if (checking) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6 py-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Departments &amp; Positions</h1>
        <p className="text-sm text-muted-foreground mt-1">
          The organisation: departments, the modules they own, positions and reporting lines. Records in use are never deleted, only set inactive.
        </p>
      </div>
      <OrganizationPage />
    </div>
  );
}
