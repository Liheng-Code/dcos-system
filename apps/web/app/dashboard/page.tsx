"use client";

import { useState } from "react";
import { ControlRoom } from "@/components/dashboard/control-room";
import { useProject } from "@/components/dashboard/project-context";
import { CostDashboard } from "@/components/qs/cost-control";
import { ProgressDashboard } from "@/components/dashboard/progress-dashboard";
import { AdminDashboardWidget } from "@/components/administration/admin-dashboard-widget";
import { cn } from "@/lib/utils";

type DashboardTab = "executive" | "cost" | "progress";

export default function DashboardPage() {
  const [tab, setTab] = useState<DashboardTab>("executive");
  const { selectedProjectId, selectedProject } = useProject();

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Project dashboard</h1>
          <p className="text-sm text-muted-foreground">
            {tab === "executive" ? "Project control room — actions, schedule and cost health" : tab === "cost" ? "Project-specific cost, cash flow, and commercial controls" : "Execution status, schedule health, and delivery priorities"}
          </p>
        </div>
        <div
          aria-label="Dashboard views"
          className="inline-flex max-w-full overflow-x-auto rounded-lg border border-border bg-muted/50 p-1"
          role="group"
        >
          <button
            type="button"
            onClick={() => setTab("executive")}
            aria-pressed={tab === "executive"}
            className={cn(
              "shrink-0 whitespace-nowrap rounded-md px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
              tab === "executive"
                ? "bg-primary text-primary-foreground shadow-ds-1"
                : "text-muted-foreground hover:bg-background/70 hover:text-foreground",
            )}
          >
            Executive dashboard
          </button>
          <button
            type="button"
            onClick={() => setTab("cost")}
            aria-pressed={tab === "cost"}
            className={cn(
              "shrink-0 whitespace-nowrap rounded-md px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
              tab === "cost"
                ? "bg-primary text-primary-foreground shadow-ds-1"
                : "text-muted-foreground hover:bg-background/70 hover:text-foreground",
            )}
          >
            Cost Dashboard
          </button>
          <button
            type="button"
            onClick={() => setTab("progress")}
            aria-pressed={tab === "progress"}
            className={cn(
              "shrink-0 whitespace-nowrap rounded-md px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
              tab === "progress"
                ? "bg-primary text-primary-foreground shadow-ds-1"
                : "text-muted-foreground hover:bg-background/70 hover:text-foreground",
            )}
          >
            Progress dashboard
          </button>
        </div>
      </div>
      {tab === "executive" ? (
        <>
          <ControlRoom
            projectId={selectedProjectId || null}
            projectName={selectedProject?.project_name}
            projectCode={selectedProject?.project_code}
            projectProgress={selectedProject?.progress_percentage}
          />
          {/* USR-11 — Admin Dashboard Widget. Self-gated: renders nothing for non-admin/HR
              viewers, so it's safe to always mount here. */}
          <AdminDashboardWidget />
        </>
      ) : tab === "cost" && selectedProjectId ? (
        <CostDashboard projectId={selectedProjectId} projectName={selectedProject?.project_name} />
      ) : tab === "progress" && selectedProjectId ? (
        <ProgressDashboard projectId={selectedProjectId} projectName={selectedProject?.project_name} projectProgress={selectedProject?.progress_percentage} />
      ) : (
        <div className="rounded-xl border border-dashed border-line-strong bg-surface-card py-16 text-center text-sm text-text-faint">
          Select a project from the project switcher to view its {tab === "progress" ? "Progress" : "Cost"} Dashboard.
        </div>
      )}
    </div>
  );
}
