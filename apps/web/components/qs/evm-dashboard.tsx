"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Activity, AlertTriangle, Loader2, RefreshCw, TrendingDown, TrendingUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  currency,
  getProjectCostAnalytics,
  percent,
  ratio,
  type ProjectCostAnalytics,
} from "@/lib/evm-service";
import { toast } from "sonner";

interface Props {
  projectId: string;
}

function Kpi({ label, value, tone = "neutral" }: { label: string; value: string; tone?: "neutral" | "good" | "bad" | "warn" }) {
  const toneClass = {
    neutral: "text-text-strong",
    good: "text-status-ontrack-fg",
    bad: "text-status-blocked-fg",
    warn: "text-status-atrisk-fg",
  }[tone];
  return (
    <div className="rounded-xl border border-line-hairline bg-surface-card p-4 shadow-ds-1">
      <div className={cn("text-xl font-semibold tabular-nums", toneClass)}>{value}</div>
      <div className="font-mono mt-1 text-[10px] uppercase tracking-[0.09em] text-text-faint">{label}</div>
    </div>
  );
}

export function EvmDashboard({ projectId }: Props) {
  const [project, setProject] = useState<ProjectCostAnalytics | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [row] = await getProjectCostAnalytics(projectId);
      setProject(row ?? null);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to load EVM dashboard");
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    void Promise.resolve().then(() => load());
  }, [load]);

  const trend = useMemo(() => {
    if (!project?.evm) return null;
    if ((project.evm.cpi ?? 1) < 0.95 || (project.evm.spi ?? 1) < 0.95) return "risk";
    if ((project.evm.cpi ?? 0) >= 1 && (project.evm.spi ?? 0) >= 1) return "good";
    return "watch";
  }, [project]);

  if (loading) {
    return <div className="flex justify-center py-20"><Loader2 className="h-6 w-6 animate-spin text-text-faint" /></div>;
  }

  if (!project || !project.evm) {
    return (
      <div className="rounded-xl border border-dashed border-line-hairline py-16 text-center text-sm text-text-faint">
        Add BOQ budget, cost transactions, and task progress to calculate project EVM.
      </div>
    );
  }

  const { evm } = project;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-text-strong">Earned value dashboard</h2>
          <p className="text-sm text-text-muted">
            {project.projectCode ? `[${project.projectCode}] ` : ""}{project.projectName}
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={load}>
          <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
          Refresh
        </Button>
      </div>

      <div className={cn(
        "flex items-start gap-3 rounded-xl border p-4",
        trend === "good" && "border-status-ontrack-line bg-status-ontrack-bg",
        trend === "watch" && "border-status-atrisk-line bg-status-atrisk-bg",
        trend === "risk" && "border-status-blocked-line bg-status-blocked-bg",
      )}>
        {trend === "good" ? <TrendingUp className="mt-0.5 h-5 w-5 text-status-ontrack-fg" /> : trend === "risk" ? <TrendingDown className="mt-0.5 h-5 w-5 text-status-blocked-fg" /> : <AlertTriangle className="mt-0.5 h-5 w-5 text-status-atrisk-fg" />}
        <div>
          <div className="text-sm font-semibold text-text-strong">
            {trend === "good" ? "Project is performing within EVM targets" : trend === "risk" ? "Cost or schedule performance needs action" : "Project is close to control thresholds"}
          </div>
          <div className="mt-1 text-xs text-text-muted">
            CPI {ratio(evm.cpi)} and SPI {ratio(evm.spi)} are calculated from BOQ budget, actual costs, and baseline task progress.
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="BAC" value={currency(evm.bac)} />
        <Kpi label="Earned Value" value={currency(evm.ev)} />
        <Kpi label="Planned value" value={currency(evm.pv)} />
        <Kpi label="Actual cost" value={currency(evm.ac)} />
        <Kpi label="CPI" value={ratio(evm.cpi)} tone={evm.cpi != null && evm.cpi >= 1 ? "good" : "bad"} />
        <Kpi label="SPI" value={ratio(evm.spi)} tone={evm.spi != null && evm.spi >= 1 ? "good" : "bad"} />
        <Kpi label="Cost variance" value={currency(evm.cv)} tone={evm.cv >= 0 ? "good" : "bad"} />
        <Kpi label="Schedule variance" value={currency(evm.sv)} tone={evm.sv >= 0 ? "good" : "bad"} />
        <Kpi label="EAC forecast" value={currency(evm.eac)} tone={evm.eac != null && evm.eac <= evm.bac ? "good" : "bad"} />
        <Kpi label="VAC forecast" value={currency(evm.vac)} tone={evm.vac != null && evm.vac >= 0 ? "good" : "bad"} />
        <Kpi label="TCPI" value={ratio(evm.tcpi)} tone={evm.tcpi != null && evm.tcpi <= 1 ? "good" : "warn"} />
        <Kpi label="Physical progress" value={percent(project.progress)} />
      </div>

      <div className="overflow-hidden rounded-xl border border-line-hairline bg-surface-card shadow-ds-1">
        <table className="w-full text-xs">
          <thead>
            <tr className="font-mono border-b bg-surface-page text-[10px] uppercase tracking-[0.09em] text-text-muted">
              <th className="px-3 py-2 text-left">Metric</th>
              <th className="px-3 py-2 text-right">Formula</th>
              <th className="px-3 py-2 text-right">Result</th>
            </tr>
          </thead>
          <tbody>
            {[
              ["CPI", "EV / AC", ratio(evm.cpi)],
              ["SPI", "EV / PV", ratio(evm.spi)],
              ["EAC", "BAC / CPI", currency(evm.eac)],
              ["VAC", "BAC - EAC", currency(evm.vac)],
              ["TCPI", "(BAC - EV) / (BAC - AC)", ratio(evm.tcpi)],
            ].map(([metric, formula, result]) => (
              <tr key={metric} className="border-b border-line-hairline last:border-0">
                <td className="px-3 py-2 font-semibold text-text-body">{metric}</td>
                <td className="px-3 py-2 text-right font-mono text-text-muted">{formula}</td>
                <td className="px-3 py-2 text-right font-semibold text-text-body">{result}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex items-center gap-2 rounded-xl bg-surface-page px-3 py-2 text-xs text-text-muted">
        <Activity className="h-3.5 w-3.5" />
        {project.tasks} tasks tracked, {project.delayedTasks} delayed or blocked.
      </div>
    </div>
  );
}
