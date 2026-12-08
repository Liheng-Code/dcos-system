"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  currency,
  getProjectCostAnalytics,
  percent,
  ratio,
  type ProjectCostAnalytics,
} from "@/lib/evm-service";

function variancePct(project: ProjectCostAnalytics) {
  return project.budget > 0 ? ((project.budget - project.actual) / project.budget) * 100 : 0;
}

export function PortfolioView() {
  const [projects, setProjects] = useState<ProjectCostAnalytics[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setProjects(await getProjectCostAnalytics());
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to load portfolio view");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(() => load());
  }, [load]);

  const totals = useMemo(() => {
    const budget = projects.reduce((sum, project) => sum + project.budget, 0);
    const actual = projects.reduce((sum, project) => sum + project.actual, 0);
    const eac = projects.reduce((sum, project) => sum + (project.evm?.eac ?? project.budget), 0);
    const over = projects.filter((project) => project.actual > project.budget && project.budget > 0).length;
    const atRisk = projects.filter((project) => (project.evm?.cpi ?? 1) < 0.95 || (project.evm?.spi ?? 1) < 0.95).length;
    return { budget, actual, variance: budget - actual, eac, over, atRisk };
  }, [projects]);

  if (loading) {
    return <div className="flex justify-center py-20"><Loader2 className="h-6 w-6 animate-spin text-text-faint" /></div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-text-strong">Portfolio cost view</h2>
          <p className="text-sm text-text-muted">Executive summary across active project budgets, actuals, and EVM forecasts.</p>
        </div>
        <Button variant="outline" size="sm" onClick={load}>
          <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
          Refresh
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
        {[
          ["Projects", projects.length.toLocaleString(), "text-text-strong"],
          ["Portfolio Value", currency(totals.budget), "text-text-strong"],
          ["Spent To Date", currency(totals.actual), "text-text-strong"],
          ["Variance", currency(totals.variance), totals.variance >= 0 ? "text-status-ontrack-fg" : "text-status-blocked-fg"],
          ["Forecast EAC", currency(totals.eac), totals.eac <= totals.budget ? "text-status-ontrack-fg" : "text-status-blocked-fg"],
          ["At Risk", totals.atRisk.toLocaleString(), totals.atRisk === 0 ? "text-status-ontrack-fg" : "text-status-blocked-fg"],
        ].map(([label, value, color]) => (
          <div key={label} className="rounded-xl border border-line-hairline bg-surface-card p-4 shadow-ds-1">
            <div className={cn("text-xl font-semibold tabular-nums", color)}>{value}</div>
            <div className="font-mono mt-1 text-[10px] uppercase tracking-[0.09em] text-text-faint">{label}</div>
          </div>
        ))}
      </div>

      {totals.atRisk > 0 && (
        <div className="flex items-start gap-3 rounded-xl border border-status-atrisk-line bg-status-atrisk-bg p-4">
          <AlertTriangle className="mt-0.5 h-5 w-5 text-status-atrisk-fg" />
          <div>
            <div className="text-sm font-semibold text-text-strong">{totals.atRisk} project{totals.atRisk === 1 ? "" : "s"} below EVM control threshold</div>
            <div className="mt-1 text-xs text-text-muted">Projects with CPI or SPI below 0.95 should be reviewed for cost or schedule recovery actions.</div>
          </div>
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-line-hairline bg-surface-card shadow-ds-1">
        <table className="w-full text-xs">
          <thead>
            <tr className="font-mono border-b bg-surface-page text-[10px] uppercase tracking-[0.09em] text-text-muted">
              <th className="px-3 py-2 text-left">Project</th>
              <th className="px-3 py-2 text-right">Budget</th>
              <th className="px-3 py-2 text-right">Actual</th>
              <th className="px-3 py-2 text-right">Variance</th>
              <th className="px-3 py-2 text-right">Progress</th>
              <th className="px-3 py-2 text-right">CPI</th>
              <th className="px-3 py-2 text-right">SPI</th>
              <th className="px-3 py-2 text-right">EAC</th>
              <th className="px-3 py-2 text-center">Health</th>
            </tr>
          </thead>
          <tbody>
            {projects.map((project) => {
              const variance = project.budget - project.actual;
              const cpi = project.evm?.cpi ?? null;
              const spi = project.evm?.spi ?? null;
              const risk = (cpi ?? 1) < 0.95 || (spi ?? 1) < 0.95 || variance < 0;
              return (
                <tr key={project.projectId} className="border-b border-line-hairline last:border-0 hover:bg-surface-hover/60">
                  <td className="px-3 py-2">
                    <div className="font-semibold text-text-body">{project.projectName}</div>
                    <div className="mt-0.5 font-mono text-[10px] text-text-faint">{project.projectCode ?? project.projectStatus}</div>
                  </td>
                  <td className="px-3 py-2 text-right font-medium">{currency(project.budget)}</td>
                  <td className="px-3 py-2 text-right">{currency(project.actual)}</td>
                  <td className={cn("px-3 py-2 text-right font-semibold", variance >= 0 ? "text-status-ontrack-fg" : "text-status-blocked-fg")}>
                    {currency(variance)} <span className="text-[10px] font-normal text-text-faint">({percent(variancePct(project))})</span>
                  </td>
                  <td className="px-3 py-2 text-right">{percent(project.progress)}</td>
                  <td className={cn("px-3 py-2 text-right", cpi != null && cpi < 1 && "text-status-blocked-fg")}>{ratio(cpi)}</td>
                  <td className={cn("px-3 py-2 text-right", spi != null && spi < 1 && "text-status-blocked-fg")}>{ratio(spi)}</td>
                  <td className="px-3 py-2 text-right">{currency(project.evm?.eac)}</td>
                  <td className="px-3 py-2 text-center">
                    <span className={cn(
                      "rounded-full px-2 py-0.5 text-[10px] font-medium",
                      risk ? "bg-status-blocked-bg text-status-blocked-fg" : "bg-status-ontrack-bg text-status-ontrack-fg",
                    )}>
                      {risk ? "At risk" : "On track"}
                    </span>
                  </td>
                </tr>
              );
            })}
            {projects.length === 0 && (
              <tr>
                <td colSpan={9} className="px-3 py-10 text-center text-sm text-text-faint">No projects found.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
