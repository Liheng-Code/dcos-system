"use client";

import { Suspense } from "react";
import { Loader2, Route } from "lucide-react";
import { PlanPageShell } from "@/components/planning/plan-page-shell";
import { BoqStepsView } from "@/components/planning/boq-to-programme/boq-steps-view";

export default function BoqToProgrammePage() {
  return (
    <Suspense fallback={<div className="flex h-full items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>}>
      <PlanPageShell
        title="BOQ to Programme"
        description="Link the BOQ, check it, generate the programme, then track what the work needs"
        icon={Route}
      >
        <BoqStepsView />
      </PlanPageShell>
    </Suspense>
  );
}
