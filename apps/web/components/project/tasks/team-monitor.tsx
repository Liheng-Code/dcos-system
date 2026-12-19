"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  ListChecks,
  Loader2,
  RefreshCw,
  Undo2,
  UserX,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { KPICard } from "@/components/ui/kpi-card";
import { Label } from "@/components/ui/label";
import { type WbsTaskRecord } from "@/components/project/wbs/wbs-types";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { canApproveTasks, canPlanTeam, isActiveTask, type TaskViewer } from "@/lib/task-scope";
import { type CapacityResult } from "@/lib/project/tasks/capacity";
import { loadEmployeeCapacity } from "@/lib/project/tasks/capacity-service";
import { resolveBlocker, reviewTask } from "@/lib/project/tasks/staff-task-service";
import { setTaskPlanning } from "@/lib/project/tasks/team-plan-service";
import {
  listOpenBlockersByTaskIds,
  listProfilesByDepartmentIds,
  listTaskReviewDecisions,
  listTeamTasksByDepartmentIds,
} from "@/lib/project/tasks/tasks-queries";

interface ProjectRef {
  project_code: string;
  project_name: string;
}

type TeamTask = WbsTaskRecord & {
  projects?: ProjectRef | ProjectRef[] | null;
};

type Blocker = {
  id: string;
  wbs_task_id: string;
  title: string;
  required_action: string | null;
  status: string;
};

type ProfileOption = { id: string; full_name: string };

const field = "w-full rounded-lg border border-line-hairline bg-surface-card px-3 py-2 text-sm outline-none focus:border-status-complete-dot";

type Filter = "all" | "in_progress" | "overdue" | "awaiting" | "blocked" | "unassigned" | "returned";

const todayIso = () => new Date().toISOString().slice(0, 10);

const label = (s: string) => s.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

function projectLabel(t: TeamTask): string {
  const p = Array.isArray(t.projects) ? t.projects[0] : t.projects;
  return p ? `${p.project_code} · ${p.project_name}` : "Project";
}

function addDays(iso: string, n: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
}

function daysBetween(fromIso: string, toIso: string): number {
  return Math.max(
    0,
    Math.round((Date.parse(`${toIso}T00:00:00Z`) - Date.parse(`${fromIso}T00:00:00Z`)) / 86_400_000),
  );
}

function weekStartIso(): string {
  const d = new Date();
  const day = d.getUTCDay();
  const diff = day === 0 ? 6 : day - 1;
  d.setUTCDate(d.getUTCDate() - diff);
  return d.toISOString().slice(0, 10);
}

const LEVEL_STYLE: Record<string, string> = {
  ok: "border-status-ontrack-line bg-status-ontrack-bg text-status-ontrack-fg",
  warn: "border-status-atrisk-line bg-status-atrisk-bg text-status-atrisk-fg",
  over: "border-status-blocked-line bg-status-blocked-bg text-status-blocked-fg",
  unknown: "border-status-draft-line bg-status-draft-bg text-status-draft-fg",
};

const TONE_STYLE: Record<"red" | "amber" | "blue", { chip: string; icon: string }> = {
  red: { chip: "bg-status-blocked-bg text-status-blocked-fg", icon: "text-status-blocked-fg" },
  amber: { chip: "bg-status-atrisk-bg text-status-atrisk-fg", icon: "text-status-atrisk-fg" },
  blue: { chip: "bg-surface-info-soft text-tone-info-fg", icon: "text-text-link" },
};

interface ExceptionCardProps {
  icon: LucideIcon;
  title: string;
  tone: "red" | "amber" | "blue";
  tasks: TeamTask[];
  emptyText: string;
  onOpenTask: (id: string) => void;
  onViewAll?: () => void;
}

function ExceptionCard({ icon: Icon, title, tone, tasks, emptyText, onOpenTask, onViewAll }: ExceptionCardProps) {
  const style = TONE_STYLE[tone];
  return (
    <div className="flex flex-col rounded-2xl border border-line-hairline bg-surface-card p-4 shadow-ds-1">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Icon className={cn("h-4 w-4", style.icon)} />
          <h3 className="text-sm font-semibold">{title}</h3>
        </div>
        <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums", style.chip)}>
          {tasks.length}
        </span>
      </div>
      <div className="mt-2 flex-1">
        {tasks.length === 0 ? (
          <p className="py-2 text-xs text-text-faint">{emptyText}</p>
        ) : (
          <ul className="space-y-1">
            {tasks.slice(0, 3).map((t) => (
              <li key={t.id}>
                <button
                  type="button"
                  onClick={() => onOpenTask(t.id)}
                  className="flex w-full items-center justify-between gap-2 rounded-lg px-1.5 py-1 text-left text-xs hover:bg-surface-hover"
                >
                  <span className="truncate">
                    <span className="font-mono text-[10px] text-text-faint">{t.task_code}</span> {t.task_name}
                  </span>
                  <span className="shrink-0 tabular-nums text-text-muted">
                    {t.owner_name ?? "Unassigned"}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {onViewAll && tasks.length > 0 && (
        <button
          type="button"
          onClick={onViewAll}
          className="mt-2 self-start text-xs font-medium text-text-body hover:text-text-strong"
        >
          View all {tasks.length} →
        </button>
      )}
    </div>
  );
}

function ReviewDialog({ task, onClose, onDone }: { task: TeamTask; onClose: () => void; onDone: () => void }) {
  const supabase = useMemo(() => createClient(), []);
  const [comments, setComments] = useState("");
  const [corrections, setCorrections] = useState("");
  const [busy, setBusy] = useState(false);

  async function decide(decision: "approved" | "returned") {
    setBusy(true);
    try {
      await reviewTask(supabase, task.id, decision, { comments, corrections });
      toast.success(decision === "approved" ? "Approved" : "Returned for revision");
      onDone();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Action failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-base">
            {task.task_code} · Review
          </DialogTitle>
          <DialogDescription>{task.task_name}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3 text-sm">
          <div>
            <Label className="text-xs">Comments</Label>
            <textarea className={field} rows={2} value={comments} onChange={(e) => setComments(e.target.value)} />
          </div>
          <div>
            <Label className="text-xs">Required corrections (when returning)</Label>
            <textarea
              className={field}
              rows={2}
              value={corrections}
              onChange={(e) => setCorrections(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" disabled={busy} onClick={() => void decide("returned")}>
              Return for revision
            </Button>
            <Button disabled={busy} onClick={() => void decide("approved")}>
              Approve
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function BlockersDialog({
  task,
  blockers,
  userId,
  onClose,
  onDone,
}: {
  task: TeamTask;
  blockers: Blocker[];
  userId: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const supabase = useMemo(() => createClient(), []);
  const [busy, setBusy] = useState(false);

  async function resolve(id: string) {
    const comment = window.prompt("How was it resolved?");
    if (!comment) return;
    setBusy(true);
    try {
      await resolveBlocker(supabase, id, userId, comment);
      toast.success("Blocker resolved");
      onDone();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not resolve blocker");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-base">
            {task.task_code} · Blockers
          </DialogTitle>
          <DialogDescription>{task.task_name}</DialogDescription>
        </DialogHeader>
        <div className="space-y-2 text-sm">
          {blockers.length === 0 ? (
            <p className="text-xs text-text-muted">No open blockers reported.</p>
          ) : (
            blockers.map((b) => (
              <div key={b.id} className="rounded-lg border border-line-hairline p-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium">{b.title}</span>
                  <span className="text-xs text-text-muted">{label(b.status)}</span>
                </div>
                {b.required_action && <div className="text-xs text-text-body">Needs: {b.required_action}</div>}
                <Button
                  size="sm"
                  variant="outline"
                  className="mt-1 h-7 text-xs"
                  disabled={busy}
                  onClick={() => void resolve(b.id)}
                >
                  Mark resolved
                </Button>
              </div>
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function TeamMonitor({ viewer }: { viewer: TaskViewer }) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [tasks, setTasks] = useState<TeamTask[]>([]);
  const [returnedIds, setReturnedIds] = useState<Set<string>>(new Set());
  const [blockers, setBlockers] = useState<Blocker[]>([]);
  const [profiles, setProfiles] = useState<ProfileOption[]>([]);
  const [capacity, setCapacity] = useState<Map<string, CapacityResult>>(new Map());
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [reviewTarget, setReviewTarget] = useState<TeamTask | null>(null);
  const [blockersTarget, setBlockersTarget] = useState<TeamTask | null>(null);
  const [memberFilter, setMemberFilter] = useState("");
  const [filter, setFilter] = useState<Filter>("all");

  const departmentIds = viewer.managedDepartmentIds;
  const canReassign = canPlanTeam(viewer);
  const canApprove = canApproveTasks(viewer);

  const load = useCallback(async () => {
    if (departmentIds.length === 0) {
      setTasks([]);
      setReturnedIds(new Set());
      setBlockers([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    const { data, error } = await listTeamTasksByDepartmentIds(departmentIds);
    if (error) {
      toast.error(error.message);
      setLoading(false);
      return;
    }
    const records = (data ?? []) as unknown as TeamTask[];
    setTasks(records);

    const activeIds = records.filter(isActiveTask).map((t) => t.id);
    if (activeIds.length === 0) {
      setReturnedIds(new Set());
      setBlockers([]);
    } else {
      const [{ data: reviews }, { data: blockerRows }] = await Promise.all([
        listTaskReviewDecisions(activeIds),
        listOpenBlockersByTaskIds(activeIds),
      ]);
      const latest = new Map<string, string>();
      for (const r of reviews ?? []) {
        const id = r.wbs_task_id as string;
        if (!latest.has(id)) latest.set(id, String(r.decision));
      }
      setReturnedIds(new Set([...latest].filter(([, d]) => d === "returned").map(([id]) => id)));
      setBlockers((blockerRows ?? []) as Blocker[]);
    }
    setLoading(false);
  }, [departmentIds]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  useEffect(() => {
    if (departmentIds.length === 0) return;
    let cancelled = false;
    void (async () => {
      const { data } = await listProfilesByDepartmentIds(departmentIds);
      if (cancelled) return;
      setProfiles(
        (data ?? []).map((p) => ({
          id: p.id as string,
          full_name: (p.full_name as string | null) ?? "Unnamed",
        })),
      );
    })();
    return () => {
      cancelled = true;
    };
  }, [departmentIds]);

  const today = todayIso();
  const weekStart = useMemo(() => weekStartIso(), []);
  const weekEnd = useMemo(() => addDays(weekStart, 6), [weekStart]);

  const active = useMemo(() => tasks.filter(isActiveTask), [tasks]);

  const members = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of tasks) {
      if (t.owner_id) map.set(t.owner_id, t.owner_name ?? "Unnamed");
    }
    return [...map.entries()]
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [tasks]);

  const memberIds = useMemo(() => members.map((m) => m.id), [members]);

  useEffect(() => {
    if (memberIds.length === 0) return;
    let cancelled = false;
    void (async () => {
      const map = await loadEmployeeCapacity(supabase, {
        profileIds: memberIds,
        from: weekStart,
        to: weekEnd,
      });
      if (!cancelled) setCapacity(map);
    })();
    return () => {
      cancelled = true;
    };
  }, [supabase, memberIds, weekStart, weekEnd]);

  const counts = useMemo(
    () => ({
      open: active.length,
      inProgress: active.filter((t) => t.status === "in_progress").length,
      overdue: active.filter((t) => t.end_date && t.end_date < today).length,
      awaiting: tasks.filter((t) => t.status === "review" || t.status === "submitted").length,
      blocked: active.filter((t) => t.is_blocked || t.status === "blocked").length,
      returned: active.filter((t) => returnedIds.has(t.id)).length,
      completedThisWeek: tasks.filter(
        (t) =>
          ["completed", "closed", "approved"].includes(t.status) &&
          (t.actual_finish_date ?? t.end_date ?? "") >= weekStart,
      ).length,
    }),
    [active, tasks, today, weekStart, returnedIds],
  );

  const memberStats = useMemo(() => {
    const map = new Map<string, { id: string; name: string; open: number; overdue: number }>();
    for (const m of members) map.set(m.id, { ...m, open: 0, overdue: 0 });
    for (const t of active) {
      if (!t.owner_id) continue;
      const s = map.get(t.owner_id);
      if (!s) continue;
      s.open += 1;
      if (t.end_date && t.end_date < today) s.overdue += 1;
    }
    return [...map.values()];
  }, [members, active, today]);

  const exceptions = useMemo(
    () => ({
      overdueSla: active.filter((t) => t.end_date && t.end_date < today && daysBetween(t.end_date, today) > 3),
      awaiting: tasks.filter((t) => t.status === "review" || t.status === "submitted"),
      returned: active.filter((t) => returnedIds.has(t.id)),
      unassigned: active.filter((t) => !t.owner_id && t.start_date && t.start_date < today),
      blocked: active.filter((t) => t.is_blocked || t.status === "blocked"),
    }),
    [active, tasks, today, returnedIds],
  );

  const rows = useMemo(() => {
    let list = tasks;
    if (memberFilter) list = list.filter((t) => t.owner_id === memberFilter);
    switch (filter) {
      case "in_progress":
        list = list.filter((t) => t.status === "in_progress");
        break;
      case "overdue":
        list = list.filter((t) => isActiveTask(t) && t.end_date && t.end_date < today);
        break;
      case "awaiting":
        list = list.filter((t) => t.status === "review" || t.status === "submitted");
        break;
      case "blocked":
        list = list.filter((t) => isActiveTask(t) && (t.is_blocked || t.status === "blocked"));
        break;
      case "unassigned":
        list = list.filter((t) => isActiveTask(t) && !t.owner_id);
        break;
      case "returned":
        list = list.filter((t) => returnedIds.has(t.id));
        break;
      default:
        break;
    }
    return list;
  }, [tasks, memberFilter, filter, today, returnedIds]);

  const filters: { key: Filter; label: string; count: number }[] = [
    { key: "all", label: "All", count: tasks.length },
    { key: "in_progress", label: "In progress", count: counts.inProgress },
    { key: "overdue", label: "Overdue", count: counts.overdue },
    { key: "awaiting", label: "Awaiting approval", count: counts.awaiting },
    { key: "blocked", label: "Blocked", count: counts.blocked },
    { key: "unassigned", label: "Unassigned", count: active.filter((t) => !t.owner_id).length },
    { key: "returned", label: "Returned", count: counts.returned },
  ];

  const openTask = (id: string) => router.push(`/dashboard/tasks/${id}`);

  const blockersFor = (taskId: string) => blockers.filter((b) => b.wbs_task_id === taskId);

  const isMyReview = (t: TeamTask) =>
    canApprove && t.status === "review" && (t.reviewer_id === viewer.userId || t.approver_id === viewer.userId);

  const hasOpenBlocker = (t: TeamTask) =>
    isActiveTask(t) && (t.is_blocked || t.status === "blocked") && blockersFor(t.id).length > 0;

  async function reassign(task: TeamTask, ownerId: string) {
    setSavingId(task.id);
    try {
      await setTaskPlanning(supabase, task.id, { owner_id: ownerId || null });
      toast.success(ownerId ? "Owner updated" : "Task unassigned");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not change the owner");
    } finally {
      setSavingId(null);
    }
  }

  return (
    <div className="flex h-full flex-col gap-4 overflow-auto py-4">
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line-hairline bg-surface-card px-5 py-4 shadow-ds-1">
        <div>
          <div className="text-xs font-medium text-text-muted">DCOS / my tasks</div>
          <h1 className="text-xl font-bold tracking-tight">Team monitor</h1>
          <div className="mt-0.5 text-xs text-text-muted">
            {viewer.departmentName ?? "Department"} · {departmentIds.length} department
            {departmentIds.length === 1 ? "" : "s"} · {counts.open} active · {counts.overdue} overdue
          </div>
        </div>
        <Button
          size="sm"
          variant="outline"
          className="gap-1 rounded-lg text-xs"
          onClick={() => void load()}
        >
          <RefreshCw className="h-3.5 w-3.5" /> Refresh
        </Button>
      </header>

      <section className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
        <KPICard label="Open" value={counts.open} icon={ListChecks} />
        <KPICard label="In progress" value={counts.inProgress} icon={ClipboardCheck} />
        <KPICard
          label="Overdue"
          value={counts.overdue}
          icon={AlertTriangle}
          accentClass={counts.overdue ? "bg-status-blocked-dot" : undefined}
        />
        <KPICard label="Awaiting approval" value={counts.awaiting} icon={ClipboardCheck} />
        <KPICard
          label="Blocked"
          value={counts.blocked}
          icon={AlertTriangle}
          accentClass={counts.blocked ? "bg-status-atrisk-dot" : undefined}
        />
        <KPICard
          label="Done this week"
          value={counts.completedThisWeek}
          icon={CheckCircle2}
        />
      </section>

      <section className="rounded-2xl border border-line-hairline bg-surface-card p-4 shadow-ds-1">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">
            Team load{" "}
            <span className="font-normal text-text-muted">
              · {weekStart} → {weekEnd}
            </span>
          </h2>
          <span className="text-xs text-text-muted">
            {memberStats.length} member{memberStats.length === 1 ? "" : "s"} with assigned tasks
          </span>
        </div>
        {memberStats.length === 0 ? (
          <div className="py-4 text-center text-xs text-text-faint">No assigned tasks yet.</div>
        ) : (
          <div className="flex gap-2 overflow-x-auto pb-1">
            {memberStats.map((m) => {
              const cap = capacity.get(m.id);
              const level = cap?.level ?? "unknown";
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMemberFilter(memberFilter === m.id ? "" : m.id)}
                  className={cn(
                    "min-w-[160px] shrink-0 rounded-xl border border-line-hairline p-3 text-left transition hover:shadow-ds-1",
                    memberFilter === m.id && "ring-2 ring-graphite-90",
                  )}
                >
                  <div className="truncate text-sm font-medium">{m.name}</div>
                  <div className="mt-1 flex flex-wrap gap-1 text-[10px]">
                    <span className="rounded-full bg-surface-sunken px-1.5 py-0.5 text-text-body">
                      {m.open} open
                    </span>
                    {m.overdue > 0 && (
                      <span className="rounded-sm bg-status-blocked-bg px-1.5 py-0.5 text-status-blocked-fg">
                        {m.overdue} overdue
                      </span>
                    )}
                  </div>
                  <div
                    className={cn(
                      "mt-2 inline-flex rounded-full border px-2 py-0.5 text-[10px] font-medium",
                      LEVEL_STYLE[level],
                    )}
                  >
                    {cap?.utilizationPct == null
                      ? "No capacity data"
                      : `${Math.round(cap.utilizationPct)}% week load`}
                  </div>
                  {cap && (
                    <div className="mt-1 text-[10px] tabular-nums text-text-muted">
                      {Math.round(cap.plannedHours)}h / {Math.round(cap.availableHours)}h available
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </section>

      <section className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        <ExceptionCard
          icon={Clock}
          title="Overdue > 3 days"
          tone="red"
          tasks={exceptions.overdueSla}
          emptyText="Nothing past its SLA."
          onOpenTask={openTask}
          onViewAll={() => setFilter("overdue")}
        />
        <ExceptionCard
          icon={ClipboardCheck}
          title="Awaiting approval"
          tone="amber"
          tasks={exceptions.awaiting}
          emptyText="No approvals pending."
          onOpenTask={openTask}
          onViewAll={() => setFilter("awaiting")}
        />
        <ExceptionCard
          icon={Undo2}
          title="Returned, not resubmitted"
          tone="amber"
          tasks={exceptions.returned}
          emptyText="No returned tasks waiting."
          onOpenTask={openTask}
          onViewAll={() => setFilter("returned")}
        />
        <ExceptionCard
          icon={UserX}
          title="Unassigned past start"
          tone="red"
          tasks={exceptions.unassigned}
          emptyText="Everything past its start date has an owner."
          onOpenTask={openTask}
          onViewAll={() => setFilter("unassigned")}
        />
        <ExceptionCard
          icon={AlertTriangle}
          title="Blocked"
          tone="amber"
          tasks={exceptions.blocked}
          emptyText="Nothing blocked."
          onOpenTask={openTask}
          onViewAll={() => setFilter("blocked")}
        />
        <div className="flex flex-col justify-center rounded-2xl border border-dashed border-line-hairline bg-surface-page/60 p-4 text-xs text-text-muted">
          <span className="font-semibold text-text-body">Exceptions</span>
          <span className="mt-1">
            Surfaces work that needs a manager decision this week. Click a card, or use the status
            filters below, to drill in.
          </span>
        </div>
      </section>

      <section className="rounded-2xl border border-line-hairline bg-surface-card shadow-ds-1">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line-hairline px-4 py-3">
          <div className="flex flex-wrap gap-1">
            {filters.map((f) => (
              <Button
                key={f.key}
                size="sm"
                variant={filter === f.key ? "default" : "outline"}
                className={cn("h-7 gap-1 rounded-lg text-xs", filter === f.key && "bg-surface-inverse")}
                onClick={() => setFilter(f.key)}
              >
                {f.label}
                <span className="tabular-nums opacity-70">{f.count}</span>
              </Button>
            ))}
          </div>
          <select
            value={memberFilter}
            onChange={(e) => setMemberFilter(e.target.value)}
            className="h-7 w-44 rounded-lg border border-line-hairline bg-surface-card px-2 text-xs outline-none"
          >
            <option value="">All members</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </div>

        {loading ? (
          <div className="flex justify-center py-16">
            <Loader2 className="h-7 w-7 animate-spin text-muted-foreground" />
          </div>
        ) : rows.length === 0 ? (
          <div className="py-16 text-center text-sm text-text-muted">No team tasks here.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead>
                <tr className="border-b border-line-hairline text-[11px] font-mono uppercase tracking-[0.09em] text-text-faint">
                  <th className="px-4 py-2 font-medium">Task</th>
                  <th className="px-4 py-2 font-medium">Project</th>
                  <th className="px-4 py-2 font-medium">Owner</th>
                  <th className="px-4 py-2 font-medium">Due</th>
                  <th className="px-4 py-2 font-medium">Progress</th>
                  <th className="px-4 py-2 font-medium">Status</th>
                  <th className="px-4 py-2 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line-hairline">
                {rows.map((t) => {
                  const isOverdue = isActiveTask(t) && t.end_date && t.end_date < today;
                  const isBlocked = isActiveTask(t) && (t.is_blocked || t.status === "blocked");
                  return (
                    <tr
                      key={t.id}
                      className="cursor-pointer hover:bg-surface-hover"
                      onClick={() => openTask(t.id)}
                    >
                      <td className="max-w-[260px] px-4 py-2.5">
                        <div className="truncate font-medium">
                          <span className="font-mono text-xs text-text-faint">{t.task_code}</span>{" "}
                          {t.task_name}
                        </div>
                      </td>
                      <td className="max-w-[200px] truncate px-4 py-2.5 text-xs text-text-muted">
                        {projectLabel(t)}
                      </td>
                      <td className="px-4 py-2.5 text-xs" onClick={(e) => e.stopPropagation()}>
                        {canReassign && isActiveTask(t) ? (
                          <select
                            value={t.owner_id ?? ""}
                            disabled={savingId === t.id}
                            onChange={(e) => void reassign(t, e.target.value)}
                            className="h-7 max-w-[160px] rounded-lg border border-line-hairline bg-surface-card px-1.5 text-xs outline-none disabled:opacity-50"
                          >
                            <option value="">Unassigned</option>
                            {t.owner_id && !profiles.some((p) => p.id === t.owner_id) && (
                              <option value={t.owner_id}>{t.owner_name ?? "Current owner"}</option>
                            )}
                            {profiles.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.full_name}
                              </option>
                            ))}
                          </select>
                        ) : (
                          (t.owner_name ?? <span className="text-status-atrisk-fg">Unassigned</span>)
                        )}
                      </td>
                      <td className={cn("px-4 py-2.5 text-xs tabular-nums", isOverdue && "font-semibold text-status-blocked-fg")}>
                        {t.end_date ?? "—"}
                      </td>
                      <td className="px-4 py-2.5 text-xs tabular-nums">{Math.round(t.progress ?? 0)}%</td>
                      <td className="px-4 py-2.5">
                        <div className="flex flex-wrap gap-1">
                          <span className="rounded-full bg-surface-sunken px-2 py-0.5 text-[10px] font-medium text-text-body">
                            {label(t.status)}
                          </span>
                          {returnedIds.has(t.id) && (
                            <span className="rounded-sm bg-status-atrisk-bg px-2 py-0.5 text-[10px] font-medium text-status-atrisk-fg">
                              Returned
                            </span>
                          )}
                          {isOverdue && (
                            <span className="rounded-sm bg-status-blocked-bg px-2 py-0.5 text-[10px] font-medium text-status-blocked-fg">
                              Overdue
                            </span>
                          )}
                          {isBlocked && (
                            <span className="rounded-sm bg-status-atrisk-bg px-2 py-0.5 text-[10px] font-medium text-status-atrisk-fg">
                              Blocked
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-2.5" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center gap-1">
                          {isMyReview(t) && (
                            <Button
                              size="sm"
                              className="h-7 gap-1 rounded-lg px-2 text-[11px]"
                              onClick={() => setReviewTarget(t)}
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" /> Review
                            </Button>
                          )}
                          {hasOpenBlocker(t) && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 gap-1 rounded-lg px-2 text-[11px]"
                              onClick={() => setBlockersTarget(t)}
                            >
                              <Wrench className="h-3.5 w-3.5" /> Resolve
                            </Button>
                          )}
                          {!isMyReview(t) && !hasOpenBlocker(t) && <span className="text-xs text-text-faint">—</span>}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {reviewTarget && (
        <ReviewDialog
          task={reviewTarget}
          onClose={() => setReviewTarget(null)}
          onDone={() => {
            setReviewTarget(null);
            void load();
          }}
        />
      )}
      {blockersTarget && (
        <BlockersDialog
          task={blockersTarget}
          blockers={blockersFor(blockersTarget.id)}
          userId={viewer.userId}
          onClose={() => setBlockersTarget(null)}
          onDone={() => {
            setBlockersTarget(null);
            void load();
          }}
        />
      )}
    </div>
  );
}
