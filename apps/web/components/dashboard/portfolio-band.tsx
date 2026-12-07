"use client";

import { FileText, Handshake, HardHat, Package, AlertTriangle, ListChecks } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { KPICard } from "@/components/ui/kpi-card";
import type { PortfolioKpis } from "@/lib/control-room-service";

interface PortfolioBandProps {
  kpis: PortfolioKpis | null;
  loading: boolean;
}

export function PortfolioBand({ kpis, loading }: PortfolioBandProps) {
  const chips = kpis
    ? [
        { label: "Tender projects", value: kpis.preContractProjects, icon: Handshake, href: "/dashboard/projects?view=pipeline" },
        { label: "Awarded projects", value: kpis.postContractProjects, icon: HardHat, href: "/dashboard/projects?view=live" },
        { label: "Tasks", value: kpis.totalTasks, icon: ListChecks, href: "/dashboard/tasks" },
        { label: "Documents", value: kpis.totalDocuments, icon: FileText, href: "/dashboard/documents" },
        { label: "HSE incidents", value: kpis.hseIncidents, icon: AlertTriangle, href: "/dashboard/hse" },
        { label: "Pending procurement", value: kpis.pendingPRs + kpis.pendingPOs, icon: Package, href: "/dashboard/procurement" },
      ]
    : [];

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-dashed border-line-strong bg-surface-card p-4 text-center">
        <p className="text-sm text-text-muted">
          Select a project from the switcher to open its <span className="font-medium text-text-body">Control room</span>.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
        {loading || !kpis
          ? Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="overflow-hidden rounded-xl border border-border bg-card p-4">
                <Skeleton className="h-3 w-2/3" />
                <Skeleton className="mt-3 h-7 w-1/2" />
                <Skeleton className="mt-4 h-3 w-3/4" />
              </div>
            ))
          : chips.map((chip) => (
              <KPICard
                key={chip.label}
                label={chip.label}
                value={chip.value}
                icon={chip.icon}
                href={chip.href}
              />
            ))}
      </div>
    </div>
  );
}
