"use client";

import { SitePageShell } from "@/components/construction/site/site-page-shell";
import { SiteNcrs } from "@/components/construction/site/site-ncrs";
import { AlertTriangle } from "lucide-react";

export default function NcrsPage() {
  return (
    <SitePageShell title="NCRs" description="Non-conformance reports and corrective actions" icon={AlertTriangle} iconColor="text-status-blocked-fg" iconBg="bg-status-blocked-bg">
      <SiteNcrs />
    </SitePageShell>
  );
}
