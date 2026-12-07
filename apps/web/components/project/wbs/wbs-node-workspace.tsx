"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { CalendarDays, ExternalLink, ListChecks, Lock, TrendingUp } from "lucide-react";
import { WbsCostTab } from "@/components/project/wbs/wbs-cost-tab";
import { cn } from "@/lib/utils";
import { type WbsNodeData, type WbsNodeRecord, type WbsTaskRecord } from "@/components/project/wbs/wbs-types";

interface WbsNodeWorkspaceProps {
  node: WbsNodeData;
  nodeRecord: WbsNodeRecord | null;
  tasks: WbsTaskRecord[];
  onSave: () => void;
  /** This node, or an ancestor, is locked as the Planning backbone. */
  locked?: boolean;
}

// Node fields (code, name, type, status, ...) are edited in the WBS grid itself; the panel shows
// what the grid can't: schedule, activities and cost.
const TABS = ["details", "cost"] as const;

function dateRange(tasks: WbsTaskRecord[], field: "start_date" | "end_date") {
  const dates = tasks.map((task) => task[field]).filter((date): date is string => !!date).sort();
  if (dates.length === 0) return null;
  return field === "start_date" ? dates[0] : dates[dates.length - 1];
}

const statusText = (s: string | null | undefined) => (s ? s.replace(/_/g, " ") : "");

export function WbsNodeWorkspace({ node, nodeRecord, tasks, locked = false }: WbsNodeWorkspaceProps) {
  const [tab, setTab] = useState<(typeof TABS)[number]>("details");

  const plannedStart = dateRange(tasks, "start_date");
  const plannedFinish = dateRange(tasks, "end_date");
  const lateTasks = tasks.filter((task) => task.delay_status === "delayed" || task.delay_status === "blocked").length;
  const sortedTasks = useMemo(
    () => [...tasks].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || (a.task_code ?? "").localeCompare(b.task_code ?? "", undefined, { numeric: true })),
    [tasks],
  );

  const varianceSummary = useMemo(() => {
    const baselined = tasks.filter((t) => t.baseline_finish_date && t.end_date);
    if (baselined.length === 0) return null;
    const delayed = baselined.filter(
      (t) => new Date(t.end_date!) > new Date(t.baseline_finish_date!),
    );
    const avgDays = Math.round(
      baselined.reduce((sum, t) => {
        return sum + (new Date(t.end_date!).getTime() - new Date(t.baseline_finish_date!).getTime()) / 86400000;
      }, 0) / baselined.length,
    );
    return { total: baselined.length, delayed: delayed.length, onTime: baselined.length - delayed.length, avgDays };
  }, [tasks]);

  return (
    <div className="space-y-4">
      {locked && (
        <div className="flex items-center gap-2 rounded-lg border border-status-atrisk-line bg-status-atrisk-bg px-3 py-2 text-xs text-status-atrisk-fg">
          <Lock className="h-3.5 w-3.5 shrink-0" />
          <span>Locked — Planning backbone. Structure and GFA can&apos;t be edited until it is unlocked.</span>
        </div>
      )}
      <div>
        <div className="text-xs text-text-muted">{nodeRecord?.full_path ?? node.full_path ?? node.wbs_code}</div>
        <h2 className="mt-1 text-xl font-semibold text-text-strong">{node.wbs_name}</h2>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-[10px]">
          <span className="rounded-full bg-surface-sunken px-2 py-1 capitalize text-text-body">{statusText(node.node_type)}</span>
          <span className="rounded-full bg-surface-sunken px-2 py-1 font-mono text-text-body">{node.wbs_code}</span>
          <span className="rounded-full bg-surface-sunken px-2 py-1 text-text-body">{tasks.length} activities</span>
        </div>
      </div>

      <div className="inline-flex rounded-lg bg-surface-sunken p-1">
        {TABS.map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => setTab(item)}
            className={cn("rounded-md px-3 py-1.5 text-xs font-medium capitalize text-text-body", tab === item && "bg-surface-card text-text-strong shadow-ds-1")}
          >
            {item}
          </button>
        ))}
      </div>

      {tab === "details" && (
        <div className="space-y-4">
          <section className="rounded-xl border border-line-hairline p-4">
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <CalendarDays className="h-4 w-4" />
                Schedule
              </div>
              {lateTasks > 0 && <span className="rounded-sm bg-status-blocked-bg px-2 py-1 text-[10px] font-medium text-status-blocked-fg">{lateTasks} late</span>}
            </div>
            <div className="grid grid-cols-2 gap-6 text-xs">
              <div>
                <div className="text-[10px] font-mono uppercase tracking-[0.09em]r text-text-muted">Planned start</div>
                <div className="mt-1 font-semibold">{plannedStart ?? "-"}</div>
              </div>
              <div>
                <div className="text-[10px] font-mono uppercase tracking-[0.09em]r text-text-muted">Planned finish</div>
                <div className="mt-1 font-semibold">{plannedFinish ?? "-"}</div>
              </div>
            </div>
            <div className="mt-5">
              <div className="mb-1 flex justify-between text-xs text-text-body">
                <span>Progress weighted</span>
                <span>{node.progress_percent}%</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-surface-sunken">
                <div className="h-full bg-surface-inverse" style={{ width: `${node.progress_percent}%` }} />
              </div>
            </div>
          </section>

          {varianceSummary && (
            <section className="rounded-xl border border-line-hairline p-4">
              <div className="mb-3 flex items-center gap-2 text-sm font-semibold">
                <TrendingUp className="h-4 w-4" />
                Schedule variance
              </div>
              <div className="grid grid-cols-3 gap-3 text-xs">
                <div className="rounded-lg bg-status-ontrack-bg p-3 text-center">
                  <div className="text-lg font-bold text-status-ontrack-fg">{varianceSummary.onTime}</div>
                  <div className="text-[10px] text-status-ontrack-fg">On schedule</div>
                </div>
                <div className={`rounded-lg p-3 text-center ${varianceSummary.delayed > 0 ? "bg-status-blocked-bg" : "bg-surface-page"}`}>
                  <div className={`text-lg font-bold ${varianceSummary.delayed > 0 ? "text-status-blocked-fg" : "text-text-faint"}`}>{varianceSummary.delayed}</div>
                  <div className={`text-[10px] ${varianceSummary.delayed > 0 ? "text-status-blocked-fg" : "text-text-faint"}`}>Delayed</div>
                </div>
                <div className={`rounded-lg p-3 text-center ${varianceSummary.avgDays > 0 ? "bg-status-atrisk-bg" : "bg-surface-page"}`}>
                  <div className={`text-lg font-bold ${varianceSummary.avgDays > 0 ? "text-status-atrisk-fg" : "text-status-ontrack-fg"}`}>
                    {varianceSummary.avgDays > 0 ? "+" : ""}{varianceSummary.avgDays}d
                  </div>
                  <div className={`text-[10px] ${varianceSummary.avgDays > 0 ? "text-status-atrisk-fg" : "text-status-ontrack-fg"}`}>Avg variance</div>
                </div>
              </div>
              <div className="mt-2 text-[10px] text-text-faint">{varianceSummary.total} of {tasks.length} activities have a baseline set</div>
            </section>
          )}

          <section className="rounded-xl border border-line-hairline p-4">
            <div className="mb-3 flex items-center gap-2 text-sm font-semibold">
              <ListChecks className="h-4 w-4" />
              Activities
              <span className="text-xs font-normal text-text-muted">({tasks.length})</span>
            </div>
            {sortedTasks.length === 0 ? (
              <p className="text-xs text-text-muted">No activities directly under this node.</p>
            ) : (
              <ul className="divide-y divide-line-hairline text-xs">
                {sortedTasks.map((t) => (
                  <li key={t.id} className="flex items-center gap-2 py-1.5">
                    <span className="w-24 shrink-0 truncate font-mono text-[10px] text-text-muted">{t.task_code}</span>
                    <span className="min-w-0 flex-1 truncate">{t.task_name}</span>
                    <span className="shrink-0 capitalize text-text-muted">{statusText(t.status)}</span>
                    <span className="w-9 shrink-0 text-right tabular-nums">{Math.round(t.progress ?? 0)}%</span>
                    <Link href={`/dashboard/tasks/${t.id}`} className="shrink-0 rounded p-1 text-text-muted hover:bg-surface-active hover:text-text-strong" aria-label={`Open ${t.task_name}`}>
                      <ExternalLink className="h-3.5 w-3.5" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {tab === "cost" && (
        nodeRecord ? (
          <WbsCostTab
            projectId={nodeRecord.project_id}
            wbsNodeId={node.id}
            tasks={tasks}
            nodeBudget={node.budget_cost}
            nodeActual={node.actual_cost}
          />
        ) : (
          <div className="rounded-xl border border-dashed border-line-hairline py-8 text-center text-xs text-text-faint">
            Select a saved WBS node to view cost data.
          </div>
        )
      )}
    </div>
  );
}
