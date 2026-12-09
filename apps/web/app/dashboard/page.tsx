"use client";

import { Suspense, useState } from "react";
import { ControlRoom } from "@/components/dashboard/control-room";
import { useProject } from "@/components/dashboard/project-context";
import { CostDashboard } from "@/components/qs/cost-control";
import { ProgressDashboard } from "@/components/dashboard/progress-dashboard";
import { PortfolioDashboard } from "@/components/dashboard/portfolio-dashboard";
import { PortfolioCostView, PortfolioProgressView } from "@/components/dashboard/portfolio-views";
import { PortfolioFilterBar, usePortfolioFilters } from "@/components/dashboard/portfolio-filter-bar";
import { cn } from "@/lib/utils";

type DashboardTab = "executive" | "cost" | "progress";

const TABS: { id: DashboardTab; label: string }[] = [
  { id: "executive", label: "Executive dashboard" },
  { id: "cost", label: "Cost Dashboard" },
  { id: "progress", label: "Progress dashboard" },
];

function DashboardContent() {
  const [tab, setTab] = useState<DashboardTab>("executive");
  const { selectedProjectId, selectedProject } = useProject();
  const { filters, key } = usePortfolioFilters();

  const subtitle = !selectedProjectId
    ? tab === "executive"
      ? "All projects: company summary of the tender pipeline, delivery status and new projects"
      : tab === "cost"
        ? "All projects: budget, cost booked and forecast per project"
        : "All projects: planned against earned progress per project"
    : tab === "executive"
      ? "Project control room — actions, schedule and cost health"
      : tab === "cost"
        ? "Project-specific cost, cash flow, and commercial controls"
        : "Execution status, schedule health, and delivery priorities";

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Project dashboard</h1>
          <p className="text-sm text-muted-foreground">{subtitle}</p>
        </div>
        <div
          aria-label="Dashboard views"
          className="inline-flex max-w-full overflow-x-auto rounded-lg border border-border bg-muted/50 p-1"
          role="group"
        >
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              aria-pressed={tab === t.id}
              className={cn(
                "shrink-0 whitespace-nowrap rounded-md px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                tab === t.id
                  ? "bg-primary text-primary-foreground shadow-ds-1"
                  : "text-muted-foreground hover:bg-background/70 hover:text-foreground",
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>
      {!selectedProjectId && <PortfolioFilterBar />}
      {!selectedProjectId ? (
        // the key restarts the page on a new filter, so every block shows its loading state again
        tab === "executive" ? <PortfolioDashboard key={key} filters={filters} /> : tab === "cost" ? <PortfolioCostView key={key} filters={filters} /> : <PortfolioProgressView key={key} filters={filters} />
      ) : tab === "executive" ? (
        <ControlRoom
          projectId={selectedProjectId}
          projectName={selectedProject?.project_name}
          projectCode={selectedProject?.project_code}
          projectProgress={selectedProject?.progress_percentage}
        />
      ) : tab === "cost" ? (
        <CostDashboard projectId={selectedProjectId} projectName={selectedProject?.project_name} />
      ) : (
        <ProgressDashboard projectId={selectedProjectId} projectName={selectedProject?.project_name} projectProgress={selectedProject?.progress_percentage} />
      )}
    </div>
  );
}

export default function DashboardPage() {
  // the all-projects filters live in the URL (useSearchParams), which needs a Suspense boundary
  return (
    <Suspense fallback={<div className="py-20 text-center text-sm text-muted-foreground">Loading dashboard...</div>}>
      <DashboardContent />
    </Suspense>
  );
}
