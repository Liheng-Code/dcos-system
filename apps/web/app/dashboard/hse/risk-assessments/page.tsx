"use client";

import { HsePageShell } from "@/components/construction/hse/hse-page-shell";
import { HseRiskAssessments } from "@/components/construction/hse/hse-risk-assessments";
import { ClipboardList } from "lucide-react";

export default function RiskAssessmentsPage() {
  return (
    <HsePageShell title="Risk Assessments" description="HIRA, JSA, and risk registers" icon={ClipboardList} iconColor="text-status-atrisk-fg" iconBg="bg-status-atrisk-bg">
      <HseRiskAssessments />
    </HsePageShell>
  );
}
