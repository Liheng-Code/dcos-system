"use client";

import { PlanPageShell } from "@/components/planning/plan-page-shell";
import { PlanComparisonDashboard } from "@/components/planning/plan-comparison-dashboard";
import { GitCompare } from "lucide-react";

export default function ComparisonPage() {
  return (
    <PlanPageShell title="Schedule comparison" description="Baseline vs planned variance analysis" icon={GitCompare} iconColor="text-trade-finishes" iconBg="bg-trade-finishes/10">
      <PlanComparisonDashboard />
    </PlanPageShell>
  );
}
