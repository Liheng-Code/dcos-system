"use client";

import { PlanPageShell } from "@/components/planning/plan-page-shell";
import { PlanCostRollup } from "@/components/planning/plan-cost-rollup";
import { DollarSign } from "lucide-react";

export default function CostRollupPage() {
  return (
    <PlanPageShell
      title="Cost Rollup"
      description="Planned resource cost by WBS node, BOQ variance, and the cost-loaded S-curve / cash flow"
      icon={DollarSign}
      iconColor="text-status-ontrack-dot"
      iconBg="bg-status-ontrack-dot/15"
    >
      <PlanCostRollup />
    </PlanPageShell>
  );
}
