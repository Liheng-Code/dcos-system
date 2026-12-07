"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { listWbsTasksByProjectIdWithPlanTaskWork } from "@/lib/planning/planning-queries";
import { Loader2, Pencil, Plus, Sparkles, Users, X } from "lucide-react";
import { useProject } from "@/components/dashboard/project-context";
import { usePlanningPermissions } from "@/hooks/use-planning-permissions";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import {
  addAssignment,
  aggregateByTrade,
  aggregateByType,
  capacityPeriodsByResource,
  listCapacityPeriods,
  type ResourceCapacityRow,
  flagShortageWeeks,
  getQsResources,
  getResourceAllocation,
  listProjectAssignments,
  listResources,
  removeAssignment,
  type AllocationRow,
  type PlanResource,
  type ProjectAssignmentRow,
} from "@/lib/planning/resource-service";
import { generateResourceLoadingFromNorms } from "@/lib/planning/resource-generation-service";
import { effectiveRate, rateLabel, type QsResourceOption } from "@/lib/planning/resource-rate";
import { PlanResourceDialog } from "./plan-resource-dialog";
import { PlanLevellingPanel } from "./plan-levelling-panel";
import { BoqManpowerHistogramCard, useHasBoqHours } from "./boq-programme/loading-charts";
import { MaterialHistogramCard } from "./cost-plan/material-histogram-card";

interface ResourceTask {
  id: string; task_code: string; task_name: string; owner_name: string | null;
  start_date: string | null; end_date: string | null; progress: number;
  delay_status: string; priority: string;
}

function daysBetween(a: string, b: string): number {
  return Math.max(1, Math.round((new Date(b).getTime() - new Date(a).getTime()) / (1000 * 60 * 60 * 24)) + 1);
}

const RESOURCE_TYPE_LABEL: Record<string, string> = {
  labor: "Labor",
  equipment: "Equipment",
  material: "Material",
  subcontractor: "Subcontractor",
};

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function PlanResourceLoading() {
  const { selectedProjectId, loading: projectLoading } = useProject();
  const { can } = usePlanningPermissions();
  const [tasks, setTasks] = useState<ResourceTask[]>([]);
  const [resources, setResources] = useState<PlanResource[]>([]);
  const [assignments, setAssignments] = useState<ProjectAssignmentRow[]>([]);
  const [allocation, setAllocation] = useState<AllocationRow[]>([]);
  const [capacityRows, setCapacityRows] = useState<ResourceCapacityRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [dialogResource, setDialogResource] = useState<PlanResource | null | undefined>(undefined);
  const canGenerate = can("resources", "edit") && can("resources", "delete");
  // Projects generated from the BOQ also get the man-hour histogram (doc 24 phase 3) above the allocation view.
  const hasBoqHours = useHasBoqHours(selectedProjectId || null);

  function load() {
    if (!selectedProjectId) {
      // Deferred to a microtask so this reset (used directly as an effect
      // callback below) never calls setState synchronously within the effect body.
      Promise.resolve().then(() => {
        setTasks([]); setResources([]); setAssignments([]); setAllocation([]); setCapacityRows([]); setLoading(false);
      });
      return;
    }
    // loading starts true (see useState above); avoid a synchronous setState(true)
    // here so this can be used directly as an effect callback below.
    Promise.all([
      listWbsTasksByProjectIdWithPlanTaskWork(selectedProjectId, "id, task_code, task_name, owner_name, start_date, end_date, progress, delay_status, priority"),
      listResources(selectedProjectId),
      listProjectAssignments(selectedProjectId),
      getResourceAllocation(selectedProjectId),
      listCapacityPeriods(selectedProjectId).catch(() => [] as ResourceCapacityRow[]),
    ]).then(([taskRes, resourceRows, assignmentRows, allocationRows, capacity]) => {
      if (taskRes.error) throw new Error(taskRes.error.message);
      setTasks((taskRes.data || []) as unknown as ResourceTask[]);
      setResources(resourceRows);
      setAssignments(assignmentRows);
      setAllocation(allocationRows);
      setCapacityRows(capacity);
    }).catch((e) => toast.error(e instanceof Error ? e.message : String(e)))
      .finally(() => setLoading(false));
  }

  useEffect(load, [selectedProjectId]);

  // QS rates of the resources linked to the cost library (one request, only when any is linked).
  const qsIdsKey = useMemo(() => [...new Set(resources.map((r) => r.dwl_resource_id).filter(Boolean))].sort().join(","), [resources]);
  const [qsRates, setQsRates] = useState<{ key: string; map: Map<string, QsResourceOption> } | null>(null);
  useEffect(() => {
    if (!qsIdsKey) return;
    let live = true;
    getQsResources(qsIdsKey.split(","))
      .then((map) => { if (live) setQsRates({ key: qsIdsKey, map }); })
      .catch((e) => toast.error(e instanceof Error ? e.message : "Could not load QS rates"));
    return () => { live = false; };
  }, [qsIdsKey]);
  const qsById = qsRates?.key === qsIdsKey ? qsRates.map : null;

  const taskById = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks]);

  const assignedTaskIds = useMemo(() => new Set(assignments.map((a) => a.task_id)), [assignments]);

  const resourceGroups = useMemo(() => {
    const groups = new Map<string, ResourceTask[]>();
    for (const a of assignments) {
      const t = taskById.get(a.task_id);
      if (!t) continue;
      if (!groups.has(a.resource_id)) groups.set(a.resource_id, []);
      groups.get(a.resource_id)!.push(t);
    }
    return groups;
  }, [assignments, taskById]);

  const legacyTasks = useMemo(
    () => tasks.filter((t) => t.owner_name && !assignedTaskIds.has(t.id)),
    [tasks, assignedTaskIds],
  );

  const legacyGroups = useMemo(() => {
    const groups: Record<string, ResourceTask[]> = {};
    for (const t of legacyTasks) {
      const key = t.owner_name || "Unassigned";
      if (!groups[key]) groups[key] = [];
      groups[key].push(t);
    }
    return groups;
  }, [legacyTasks]);

  const allocationByResource = useMemo(() => {
    const map = new Map<string, Map<string, AllocationRow>>();
    for (const row of allocation) {
      if (!map.has(row.resource_id)) map.set(row.resource_id, new Map());
      map.get(row.resource_id)!.set(row.work_date, row);
    }
    return map;
  }, [allocation]);

  const capacityPeriods = useMemo(() => capacityPeriodsByResource(capacityRows), [capacityRows]);
  const periodCount = useMemo(() => {
    const n = new Map<string, number>();
    for (const r of capacityRows) n.set(r.resource_id, (n.get(r.resource_id) ?? 0) + 1);
    return n;
  }, [capacityRows]);

  // Resource histogram by type (Completion Plan 1.7) — demand vs capacity
  // aggregated across every resource of a type, independent of the
  // per-resource allocation strips above.
  const histogramByType = useMemo(() => {
    const map = new Map<string, Map<string, { demand: number; capacity: number }>>();
    for (const p of aggregateByType(allocation, resources, capacityPeriods)) {
      if (!map.has(p.resource_type)) map.set(p.resource_type, new Map());
      map.get(p.resource_type)!.set(p.work_date, { demand: p.demand, capacity: p.capacity });
    }
    return map;
  }, [allocation, resources, capacityPeriods]);
  const histogramTypes = useMemo(() => [...histogramByType.keys()].sort(), [histogramByType]);

  // Manpower required vs available BY TRADE (Phase 3) — a finer grouping than resource_type, driven by
  // plan_resources.trade (set by "Generate from Norms"; a manual resource falls back to its own name).
  const tradePoints = useMemo(() => aggregateByTrade(allocation, resources, capacityPeriods), [allocation, resources, capacityPeriods]);
  const histogramByTrade = useMemo(() => {
    const map = new Map<string, Map<string, { demand: number; capacity: number }>>();
    for (const p of tradePoints) {
      if (!map.has(p.trade)) map.set(p.trade, new Map());
      map.get(p.trade)!.set(p.work_date, { demand: p.demand, capacity: p.capacity });
    }
    return map;
  }, [tradePoints]);
  const histogramTrades = useMemo(() => [...histogramByTrade.keys()].sort(), [histogramByTrade]);
  const shortageWeeks = useMemo(() => flagShortageWeeks(tradePoints), [tradePoints]);
  const shortageWeeksByTrade = useMemo(() => {
    const map = new Map<string, number>();
    for (const w of shortageWeeks) map.set(w.trade, (map.get(w.trade) ?? 0) + 1);
    return map;
  }, [shortageWeeks]);

  async function handleGenerate() {
    if (!selectedProjectId) return;
    setGenerating(true);
    try {
      const r = await generateResourceLoadingFromNorms(selectedProjectId);
      toast.success(
        `${r.assignmentsWritten} assignment${r.assignmentsWritten === 1 ? "" : "s"} generated`
        + (r.resourcesCreated ? ` · ${r.resourcesCreated} new trade pool${r.resourcesCreated === 1 ? "" : "s"} created` : ""),
      );
      load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setGenerating(false);
    }
  }

  const relevantTasks = useMemo(
    () => tasks.filter((t) => assignedTaskIds.has(t.id) || t.owner_name),
    [tasks, assignedTaskIds],
  );

  const dateRange = useMemo(() => {
    const allDates = relevantTasks.flatMap(t => [t.start_date, t.end_date].filter(Boolean) as string[]);
    if (!allDates.length) return { min: new Date(), max: new Date() };
    return {
      min: new Date(Math.min(...allDates.map(d => new Date(d).getTime()))),
      max: new Date(Math.max(...allDates.map(d => new Date(d).getTime()))),
    };
  }, [relevantTasks]);

  const totalDays = daysBetween(dateRange.min.toISOString().slice(0, 10), dateRange.max.toISOString().slice(0, 10));
  const BAR_W = 16;
  const LABEL_W = 180;
  const chartW = totalDays * BAR_W;

  const activeResourceCount = resources.filter((r) => r.is_active).length;
  const activeResources = resources.filter((r) => r.is_active);

  async function handleAssign(taskId: string, resourceId: string) {
    try {
      await addAssignment(taskId, resourceId, 100);
      toast.success("Resource assigned");
      load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  }

  async function handleUnassign(taskId: string, resourceId: string) {
    try {
      await removeAssignment(taskId, resourceId);
      toast.success("Assignment removed");
      load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  }

  if (projectLoading || loading) return <div className="flex h-60 items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>;
  if (!selectedProjectId) return <div className="flex h-60 items-center justify-center text-sm text-muted-foreground">Select a project to view resource loading.</div>;

  function renderDayHeader() {
    return (
      <div className="flex border-b bg-muted/20 text-xs text-muted-foreground">
        <div className="shrink-0 border-r px-2 py-1 font-medium" style={{ width: LABEL_W }}>Task</div>
        <div className="flex" style={{ width: chartW }}>
          {Array.from({ length: Math.min(totalDays, 180) }).map((_, i) => {
            if (i % 7 === 0) {
              const d = new Date(dateRange.min.getTime() + i * 86400000);
              return <div key={i} className="shrink-0 border-r px-1" style={{ width: BAR_W * 7 }}>{d.getDate()}/{d.getMonth() + 1}</div>;
            }
            return null;
          })}
        </div>
      </div>
    );
  }

  function renderTaskBars(resourceTasks: ResourceTask[], assignedResourceId?: string) {
    return resourceTasks.map(t => {
      const s = t.start_date || dateRange.min.toISOString().slice(0, 10);
      const e = t.end_date || dateRange.max.toISOString().slice(0, 10);
      const x = Math.round((new Date(s).getTime() - dateRange.min.getTime()) / 86400000) * BAR_W;
      const w = daysBetween(s, e) * BAR_W;
      const color = t.delay_status === "delayed" ? "bg-status-blocked-dot" : t.delay_status === "risk" ? "bg-status-atrisk-dot" : "bg-blueprint-50";

      return (
        <div key={t.id} className="flex border-b last:border-0 hover:bg-muted/20">
          <div className="flex shrink-0 items-center gap-1 border-r px-2 py-1.5 text-xs" style={{ width: LABEL_W }}>
            <span className="truncate">
              <span className="font-medium">{t.task_code}</span>
              <span className="text-muted-foreground ml-1">{t.task_name}</span>
            </span>
            {assignedResourceId ? (
              <button
                type="button"
                onClick={() => handleUnassign(t.id, assignedResourceId)}
                className="ml-auto shrink-0 rounded p-0.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                aria-label="Remove assignment"
                title="Unassign"
              >
                <X className="h-3 w-3" />
              </button>
            ) : (
              activeResources.length > 0 && (
                <select
                  className="ml-auto shrink-0 rounded border border-border bg-background px-1 py-0.5 text-[10px]"
                  value=""
                  onChange={(ev) => ev.target.value && handleAssign(t.id, ev.target.value)}
                  aria-label="Assign to resource"
                >
                  <option value="">Assign…</option>
                  {activeResources.map((r) => (
                    <option key={r.id} value={r.id}>{r.name}</option>
                  ))}
                </select>
              )
            )}
          </div>
          <div className="relative" style={{ width: chartW }}>
            <div className={cn("absolute top-1 h-5 rounded-sm opacity-80", color)} style={{ left: x, width: Math.max(BAR_W, w) }} />
            <div className="absolute top-1 h-5 rounded-sm bg-black/20" style={{ left: x, width: Math.max(BAR_W, w * (t.progress / 100)) }} />
          </div>
        </div>
      );
    });
  }

  function renderAllocationStrip(resourceId: string, maxUnits: number) {
    const byDate = allocationByResource.get(resourceId);
    return (
      <div className="flex border-b">
        <div className="shrink-0 border-r px-2 py-1 text-[10px] font-medium text-muted-foreground" style={{ width: LABEL_W }}>
          Allocation
        </div>
        <div className="relative flex" style={{ width: chartW }}>
          {Array.from({ length: totalDays }).map((_, i) => {
            const d = new Date(dateRange.min.getTime() + i * 86400000);
            const key = d.toISOString().slice(0, 10);
            const row = byDate?.get(key);
            const color = !row || row.total_allocation <= 0
              ? "bg-transparent"
              : row.is_overallocated
                ? "bg-status-blocked-dot"
                : "bg-status-ontrack-bg";
            return (
              <div
                key={i}
                className={cn("h-4 shrink-0 border-r border-background", color)}
                style={{ width: BAR_W }}
                title={row ? `${key}: ${row.total_allocation}% of ${row.max_units ?? maxUnits}% available${row.is_overallocated ? " — OVER-ALLOCATED" : ""}` : undefined}
              />
            );
          })}
        </div>
      </div>
    );
  }

  function renderHistogramStrip(type: string) {
    const byDate = histogramByType.get(type);
    const capacity = [...(byDate?.values() ?? [])][0]?.capacity ?? 0;
    return (
      <div className="flex border-b last:border-0">
        <div className="flex shrink-0 items-center gap-1.5 border-r px-2 py-1.5 text-xs" style={{ width: LABEL_W }}>
          <span className="font-medium">{RESOURCE_TYPE_LABEL[type] ?? type}</span>
          <span className="ml-auto text-[10px] text-muted-foreground">cap {capacity}%</span>
        </div>
        <div className="relative flex" style={{ width: chartW }}>
          {Array.from({ length: totalDays }).map((_, i) => {
            const d = new Date(dateRange.min.getTime() + i * 86400000);
            const key = d.toISOString().slice(0, 10);
            const point = byDate?.get(key);
            const ratio = point && point.capacity > 0 ? point.demand / point.capacity : point && point.demand > 0 ? 2 : 0;
            const color = !point || point.demand <= 0
              ? "bg-transparent"
              : ratio > 1
                ? "bg-status-blocked-dot"
                : ratio > 0.85
                  ? "bg-status-atrisk-dot"
                  : "bg-status-ontrack-dot";
            return (
              <div
                key={i}
                className={cn("h-5 shrink-0 border-r border-background", color)}
                style={{ width: BAR_W }}
                title={point ? `${key}: ${point.demand}% demand of ${point.capacity}% capacity${ratio > 1 ? " — OVER CAPACITY" : ""}` : undefined}
              />
            );
          })}
        </div>
      </div>
    );
  }

  function renderTradeHistogramStrip(trade: string) {
    const byDate = histogramByTrade.get(trade);
    const capacity = [...(byDate?.values() ?? [])][0]?.capacity ?? 0;
    const shortageCount = shortageWeeksByTrade.get(trade) ?? 0;
    return (
      <div className="flex border-b last:border-0">
        <div className="flex shrink-0 items-center gap-1.5 border-r px-2 py-1.5 text-xs" style={{ width: LABEL_W }}>
          <span className="truncate font-medium" title={trade}>{trade}</span>
          <span className="ml-auto shrink-0 text-[10px] text-muted-foreground">avail {capacity / 100}</span>
          {shortageCount > 0 && (
            <span className="shrink-0 rounded-sm border border-status-blocked-dot/30 bg-status-blocked-dot/15 px-1.5 py-0.5 text-[9px] font-semibold text-status-blocked-dot" title={`${shortageCount} week${shortageCount === 1 ? "" : "s"} where required exceeds available`}>
              {shortageCount} short
            </span>
          )}
        </div>
        <div className="relative flex" style={{ width: chartW }}>
          {Array.from({ length: totalDays }).map((_, i) => {
            const d = new Date(dateRange.min.getTime() + i * 86400000);
            const key = d.toISOString().slice(0, 10);
            const point = byDate?.get(key);
            const ratio = point && point.capacity > 0 ? point.demand / point.capacity : point && point.demand > 0 ? 2 : 0;
            const color = !point || point.demand <= 0
              ? "bg-transparent"
              : ratio > 1
                ? "bg-status-blocked-dot"
                : ratio > 0.85
                  ? "bg-status-atrisk-dot"
                  : "bg-status-ontrack-dot";
            return (
              <div
                key={i}
                className={cn("h-5 shrink-0 border-r border-background", color)}
                style={{ width: BAR_W }}
                title={point ? `${key}: ${point.demand / 100} required of ${point.capacity / 100} available${ratio > 1 ? " — SHORTAGE" : ""}` : undefined}
              />
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {hasBoqHours && <BoqManpowerHistogramCard projectId={selectedProjectId} />}
      {hasBoqHours && <MaterialHistogramCard projectId={selectedProjectId} />}
      <div className="flex items-center justify-between">
        <div className="grid flex-1 grid-cols-3 gap-4 sm:max-w-2xl">
          <Card><CardContent className="p-4 text-center">
            <p className="text-2xl font-bold">{activeResourceCount}</p>
            <p className="text-xs text-muted-foreground">Resources</p>
          </CardContent></Card>
          <Card><CardContent className="p-4 text-center">
            <p className="text-2xl font-bold">{assignedTaskIds.size}</p>
            <p className="text-xs text-muted-foreground">Assigned tasks</p>
          </CardContent></Card>
          <Card><CardContent className="p-4 text-center">
            <p className="text-2xl font-bold">{legacyTasks.length}</p>
            <p className="text-xs text-muted-foreground">Unassigned (Legacy)</p>
          </CardContent></Card>
        </div>
        <div className="ml-4 flex gap-2">
          {canGenerate && (
            <button
              type="button"
              onClick={handleGenerate}
              disabled={generating}
              title="Rebuilds every trade's assignments from Task Work's quantity + norm (Planning ▸ Productivity). Manual assignments are never touched."
              className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-xs font-semibold hover:bg-muted disabled:opacity-50"
            >
              {generating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />} Generate from Norms
            </button>
          )}
          <button
            type="button"
            onClick={() => setDialogResource(null)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
          >
            <Plus className="h-3.5 w-3.5" /> Add Resource
          </button>
        </div>
      </div>

      <p className="text-xs text-muted-foreground">
        For team capacity planning across all of a person&apos;s assignments, see the{" "}
        <Link href="/dashboard/department" className="font-medium text-primary hover:underline">
          Team planner
        </Link>.
      </p>

      {histogramTypes.length > 0 && (
        <Card>
          <CardContent className="p-4">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-sm font-semibold">Resource Histogram (by type)</span>
              <div className="flex items-center gap-3 text-[10px] text-muted-foreground">
                <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-status-ontrack-dot" /> ≤85%</span>
                <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-status-atrisk-dot" /> 85–100%</span>
                <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-status-blocked-dot" /> Over capacity</span>
              </div>
            </div>
            <div className="overflow-x-auto">
              <div className="min-w-fit">
                {renderDayHeader()}
                {histogramTypes.map((type) => <div key={type}>{renderHistogramStrip(type)}</div>)}
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {histogramTrades.length > 0 && (
        <Card>
          <CardContent className="p-4">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <span className="text-sm font-semibold">Manpower Required vs Available (by trade)</span>
                <p className="text-[10px] text-muted-foreground">Required = crew from Task Work&apos;s quantity + norm. Available = active resources&apos; capacity. Numbers are workers, not percent.</p>
              </div>
              <div className="flex items-center gap-3 text-[10px] text-muted-foreground">
                <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-status-ontrack-dot" /> ≤85%</span>
                <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-status-atrisk-dot" /> 85–100%</span>
                <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-status-blocked-dot" /> Shortage</span>
              </div>
            </div>
            {shortageWeeks.length > 0 && (
              <p className="mb-2 text-[11px] text-status-atrisk-dot">{shortageWeeks.length} trade-week{shortageWeeks.length === 1 ? "" : "s"} where required exceeds available — see the &quot;short&quot; badges below.</p>
            )}
            <div className="overflow-x-auto">
              <div className="min-w-fit">
                {renderDayHeader()}
                {histogramTrades.map((trade) => <div key={trade}>{renderTradeHistogramStrip(trade)}</div>)}
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      <PlanLevellingPanel />

      {resources.map((resource) => {
        const resourceTasks = resourceGroups.get(resource.id) ?? [];
        return (
          <Card key={resource.id} className={cn(!resource.is_active && "opacity-60")}>
            <CardContent className="p-4">
              <div className="mb-3 flex items-center gap-2">
                <Users className="h-4 w-4 text-muted-foreground" />
                <span className="text-sm font-semibold">{resource.name}</span>
                <Badge variant="outline" className="text-xs">{RESOURCE_TYPE_LABEL[resource.resource_type] ?? resource.resource_type}</Badge>
                {resource.profile_id && (
                  <>
                    <Badge variant="outline" className="border-status-complete-line bg-surface-info-soft text-xs text-tone-info-fg">Team member</Badge>
                    <span
                      className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-line-hairline text-[9px] font-semibold text-text-body"
                      title={resource.name}
                    >
                      {initials(resource.name)}
                    </span>
                  </>
                )}
                <Badge variant="outline" className="text-xs">{resourceTasks.length} tasks</Badge>
                <Badge variant="outline" className="text-xs" title={periodCount.get(resource.id) ? "Capacity changes by period: edit the resource to see the periods" : undefined}>
                  Max {resource.max_units}%{periodCount.get(resource.id) ? ` · ${periodCount.get(resource.id)} period${periodCount.get(resource.id) === 1 ? "" : "s"}` : ""}
                </Badge>
                {(() => {
                  const qs = resource.dwl_resource_id ? qsById?.get(resource.dwl_resource_id) ?? null : null;
                  if (resource.dwl_resource_id && !qsById) return null; // QS rate still loading
                  const r = effectiveRate(resource, qs);
                  if (r.source === "none" && !qs) return null;
                  return (
                    <Badge
                      variant="outline"
                      className={cn("text-xs", r.source === "qs" && "border-status-ontrack-line bg-status-ontrack-bg text-status-ontrack-fg")}
                      title={qs ? `QS ${qs.code} ${qs.name}: ${rateLabel(qs)}` : "Manual rate (not linked to the QS cost library)"}
                    >
                      {rateLabel(r)} · {r.source === "qs" ? "QS rate" : r.source === "override" ? (qs ? "override" : "manual") : "QS not priced"}
                    </Badge>
                  );
                })()}
                {!resource.is_active && <Badge variant="secondary" className="text-xs">Inactive</Badge>}
                <button
                  type="button"
                  onClick={() => setDialogResource(resource)}
                  className="ml-auto rounded p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                  aria-label="Edit resource"
                  title="Edit resource"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
              </div>

              {resourceTasks.length === 0 ? (
                <p className="rounded-md bg-muted/20 px-3 py-2 text-xs text-muted-foreground">
                  No tasks currently assigned to this resource.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <div className="min-w-fit">
                    {renderDayHeader()}
                    {renderAllocationStrip(resource.id, resource.max_units)}
                    {renderTaskBars(resourceTasks, resource.id)}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        );
      })}
      {!resources.length && (
        <p className="py-4 text-center text-sm text-muted-foreground">
          No resources created yet. Use &quot;Add Resource&quot; to create your first one.
        </p>
      )}

      <div className="pt-2">
        <h3 className="mb-3 text-sm font-semibold text-muted-foreground">Unassigned (legacy owner field)</h3>
        {Object.keys(legacyGroups).length === 0 ? (
          <p className="rounded-md bg-muted/20 px-3 py-2 text-xs text-muted-foreground">
            No legacy owner-based tasks pending resource assignment.
          </p>
        ) : (
          <div className="space-y-6">
            {Object.entries(legacyGroups).map(([owner, ownerTasks]) => (
              <Card key={owner}>
                <CardContent className="p-4">
                  <div className="mb-3 flex items-center gap-2">
                    <Users className="h-4 w-4 text-muted-foreground" />
                    <span className="text-sm font-semibold">{owner}</span>
                    <Badge variant="outline" className="text-xs">{ownerTasks.length} tasks</Badge>
                  </div>
                  <div className="overflow-x-auto">
                    <div className="min-w-fit">
                      {renderDayHeader()}
                      {renderTaskBars(ownerTasks)}
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>

      {dialogResource !== undefined && (
        <PlanResourceDialog
          projectId={selectedProjectId}
          resource={dialogResource}
          // capacity periods save inside the dialog, so reload on close too
          onClose={() => { setDialogResource(undefined); load(); }}
          onSaved={() => undefined /* the dialog closes after saving */}
        />
      )}
    </div>
  );
}
