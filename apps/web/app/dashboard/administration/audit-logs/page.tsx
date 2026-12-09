"use client";

import { Loader2 } from "lucide-react";
import { useAdminOrHrGuard } from "@/hooks/use-admin-or-hr-guard";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AuditLogPage } from "@/components/administration/audit-log-page";
import { AuditEventsPanel } from "@/components/administration/audit-events-panel";

// Two read-only views, both append-only in the database:
// - Data changes: the WP1 central audit log (public.audit_events, GET /api/admin/audit-events).
// - Account activity: 02-USR Phase 4 USR-06 account-lifecycle log (GET /api/admin/audit-logs), unchanged.
export default function AdministrationAuditLogsPage() {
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
        <h1 className="text-2xl font-bold tracking-tight">Audit logs</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Read-only record of who changed what and when. Entries cannot be edited or deleted.
        </p>
      </div>
      <Tabs defaultValue="changes">
        <TabsList>
          <TabsTrigger value="changes">Data changes</TabsTrigger>
          <TabsTrigger value="accounts">Account activity</TabsTrigger>
        </TabsList>
        <TabsContent value="changes" className="pt-2">
          <AuditEventsPanel />
        </TabsContent>
        <TabsContent value="accounts" className="pt-2">
          <AuditLogPage />
        </TabsContent>
      </Tabs>
    </div>
  );
}
