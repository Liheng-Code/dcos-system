"use client";

import { HsePageShell } from "@/components/construction/hse/hse-page-shell";
import { HseObservations } from "@/components/construction/hse/hse-observations";
import { Eye } from "lucide-react";

export default function ObservationsPage() {
  return (
    <HsePageShell title="Observations" description="Safety observations and inspections" icon={Eye} iconColor="text-trade-finishes" iconBg="bg-trade-finishes/10">
      <HseObservations />
    </HsePageShell>
  );
}
