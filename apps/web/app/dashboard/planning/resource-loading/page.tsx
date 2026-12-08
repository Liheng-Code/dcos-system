"use client";

import { PlanPageShell } from "@/components/planning/plan-page-shell";
import { PlanResourceLoading } from "@/components/planning/plan-resource-loading";
import { Users } from "lucide-react";

export default function ResourceLoadingPage() {
  return (
    <PlanPageShell title="Resource loading" description="Task allocation by resource over time" icon={Users} iconColor="text-status-atrisk-fg" iconBg="bg-status-atrisk-bg">
      <PlanResourceLoading />
    </PlanPageShell>
  );
}
