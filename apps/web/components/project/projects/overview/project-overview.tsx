"use client";

import { Fragment, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Project } from "@/lib/project/projects/project-types";
import { getProjectOverview, type ProjectOverviewData } from "@/lib/project/projects/overview-summary-service";
import { AttentionPanel } from "@/components/project/projects/overview/attention-panel";
import { KeyFactsCard } from "@/components/project/projects/overview/key-facts-card";
import { SetupHealthCard } from "@/components/project/projects/overview/setup-health-card";
import { OverviewHealthHeader } from "@/components/project/projects/overview/overview-health-header";
import { OverviewScurveMini } from "@/components/project/projects/overview/overview-scurve-mini";
import { PlanningTile, SiteTile } from "@/components/project/projects/overview/overview-discipline-tiles";
import { CommercialTile, CostTile, ProcurementTile } from "@/components/project/projects/overview/overview-money-tiles";
import { DesignTile, DocumentsTile, HseTile, QaqcTile } from "@/components/project/projects/overview/overview-quality-tiles";
import { OverviewScorecard } from "@/components/project/projects/overview/overview-scorecard";
import { Skeleton } from "@/components/ui/skeleton";
import { useCanOpenRoute } from "@/components/project/projects/overview/use-can-open-route";
import { buildScorecard, type DisciplineKey } from "@/lib/project/projects/overview-scorecard";

interface ProjectOverviewProps {
  project: Project;
  onUpdated: (project: Project) => void;
  /** Opens another tab of this project (the tiles link to where the detail lives). */
  onOpenTab?: (tab: string) => void;
}

// A live project's home, as a cockpit (doc 02-01-00-02): health and the five headline questions first (O1),
// then the progress curve beside the discipline scorecard (O4), a tile per discipline in use (O2-O4), what needs
// action and the facts. Disciplines with no records get no tile; the scorecard lists them as not in use yet.
export function ProjectOverview({ project, onUpdated, onOpenTab }: ProjectOverviewProps) {
  const [data, setData] = useState<ProjectOverviewData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const open = onOpenTab ?? (() => {});
  const canOpen = useCanOpenRoute();
  // A discipline whose module this user cannot open (role or Module Settings) is left out everywhere.
  const rows = useMemo(
    () => (data ? buildScorecard(data).filter((r) => "tab" in r.target || canOpen(r.target.href)) : []),
    [data, canOpen],
  );
  const inUse = useMemo(() => new Set(rows.filter((r) => r.state !== "not_started").map((r) => r.key)), [rows]);

  useEffect(() => {
    let alive = true;
    getProjectOverview(project.id)
      .then((d) => { if (alive) { setData(d); setError(null); } })
      .catch((e: unknown) => { if (alive) setError(e instanceof Error ? e.message : "Could not load the project summary"); });
    return () => { alive = false; };
  }, [project.id, project.start_date, project.end_date, project.contract_value]);

  return (
    <div className="space-y-5">
      {error ? (
        <div className="rounded-xl border border-line-strong bg-surface-card p-4 text-sm text-status-blocked-fg">{error}</div>
      ) : data ? (
        <OverviewHealthHeader data={data} onOpenTab={open} />
      ) : (
        <div className="rounded-xl border border-border bg-card p-4">
          <Skeleton className="mb-3 h-7 w-48" />
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
            {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-24 rounded-lg" />)}
          </div>
        </div>
      )}

      {/* Phone order: scorecard, setup, curve. From lg: the curve on the left, scorecard and setup gaps on the right. */}
      <div className="grid gap-5 lg:grid-cols-3 lg:items-start [&>*]:min-w-0">
        <div className="flex flex-col gap-5 lg:col-start-3 lg:row-start-1">
          {data ? (
            rows.length > 0 && <OverviewScorecard rows={rows} projectId={project.id} onOpenTab={open} />
          ) : !error && (
            <div className="space-y-2.5 rounded-xl border border-border bg-card p-4">
              <Skeleton className="mb-3 h-5 w-40" />
              {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-8" />)}
            </div>
          )}
          <div className="empty:hidden">
            <SetupHealthCard project={project} onUpdated={onUpdated} />
          </div>
        </div>
        <OverviewScurveMini
          className="lg:col-span-2 lg:col-start-1 lg:row-start-1"
          scurve={data?.scurve ?? null}
          loading={!data && !error}
          onOpen={() => open("scurve")}
        />
      </div>

      {/* D: one tile per discipline in use, in scorecard order */}
      {data && inUse.size > 0 && (
        <div className="grid gap-5 lg:grid-cols-2 [&>*]:min-w-0">
          {(Object.entries({
            planning: <PlanningTile data={data} />,
            site: <SiteTile data={data} />,
            commercial: <CommercialTile data={data} onOpenTab={open} />,
            cost: <CostTile data={data} />,
            procurement: <ProcurementTile data={data} />,
            design: <DesignTile data={data} />,
            documents: <DocumentsTile data={data} />,
            qaqc: <QaqcTile data={data} />,
            hse: <HseTile data={data} />,
          } satisfies Record<DisciplineKey, ReactNode>) as [DisciplineKey, ReactNode][])
            .filter(([k]) => inUse.has(k))
            .map(([k, tile]) => <Fragment key={k}>{tile}</Fragment>)}
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-3 lg:items-start [&>*]:min-w-0">
        <div className="lg:col-span-2">
          <AttentionPanel projectId={project.id} projectCode={project.project_code} waitDays={data?.summary.settings.approval_days_amber} />
        </div>
        <KeyFactsCard project={project} onUpdated={onUpdated} />
      </div>
    </div>
  );
}
