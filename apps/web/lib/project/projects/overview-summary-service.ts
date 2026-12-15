// Project Overview cockpit (doc 02-01-00-02): one RPC for the counts (project_overview_summary, security invoker)
// plus the project S-curve for planned, earned and cost. Health uses the All Projects rules (lib/portfolio-health.ts)
// and the same limits, so a project gets the same colour here as on the All Projects dashboard.

import { createClient } from "@/lib/supabase/client";
import { getProjectScurve } from "@/lib/project-scurve-service";
import { scurveMetrics, type ProjectScurveData, type ScurveMetrics } from "@/lib/project-scurve";
import { assessHealth, type HealthResult, type HealthSettings } from "@/lib/portfolio-health";

export interface ProjectOverviewSummary {
  settings: HealthSettings;
  project: {
    id: string;
    status: string;
    type: string;
    currency: string;
    contract_value: number | null;
    progress: number;
    start_date: string | null;
    end_date: string | null;
    data_date: string | null;
  };
  health: { tasks: number; delayed_tasks: number; hse_open: number; pending_approvals: number; oldest_pending_days: number };
  tasks: { total: number; done: number; cancelled: number; overdue: number };
  planning: {
    not_started: number;
    in_progress: number;
    blocked: number;
    done: number;
    due_14d: number;
    late_start: number;
    /** Next four not-done milestones, soonest first. */
    milestones: { name: string; date: string; source: "contract" | "programme" }[];
    milestones_overdue: number;
    milestones_total: number;
  };
  site: {
    units_active: number;
    last_report_date: string | null;
    /** Last 30 days, only days with at least one report. */
    days: { date: string; reports: number; workers: number }[];
  };
  procurement: {
    prs: { total: number; draft: number; in_approval: number; approved: number; returned: number };
    pos: { total: number; draft: number; in_approval: number; open: number; part_delivered: number; delivered: number; late: number };
    waiting: { count: number; oldest_days: number };
  };
  design: {
    drawings: { total: number; draft: number; in_review: number; approved: number; rejected: number };
    rfis: { total: number; open: number; answered: number; overdue: number; overdue_days: number };
  };
  documents: {
    docs: { total: number; draft: number; in_review: number; approved: number; rejected: number; overdue: number; overdue_days: number };
    submittals: { total: number; in_review: number; approved: number; revise: number; overdue: number; overdue_days: number };
    transmittals: { sent: number; ack_overdue: number };
  };
  qaqc: {
    irs: { total: number; pending: number; passed: number; failed: number };
    ncrs: { total: number; open: number; open_minor: number; open_major: number; open_critical: number; overdue: number; overdue_days: number; closed: number };
  };
  hse: {
    incidents: { total: number; open: number; serious: number; last_date: string | null };
    observations: { total: number; open: number };
    permits: { total: number; in_force: number; ending_7d: number };
    toolbox: { total: number; last_30d: number; last_date: string | null };
  };
  /** Null when the caller may not view this project's QS claims. */
  cash: {
    certified: number;
    paid: number;
    claims: number;
    vo_approved_count: number;
    vo_approved_amount: number;
    vo_pending_count: number;
    vo_pending_amount: number;
    latest_claim: { number: number; status: string; period_end: string | null } | null;
  } | null;
}

export interface ProjectOverviewData {
  summary: ProjectOverviewSummary;
  /** Null when the S-curve could not be read; the page still shows the counts. */
  scurve: ProjectScurveData | null;
  metrics: ScurveMetrics | null;
  health: HealthResult;
  /** When the figures were read (ms); "today" for the time-used tile. */
  asOf: number;
}

const n = (v: unknown) => Number(v ?? 0);
/** Picks the named keys of a JSON object as numbers (missing = 0), keeping the type of the keys. */
function numbers<K extends string>(o: Partial<Record<K, unknown>> | null | undefined, keys: K[]): Record<K, number> {
  return Object.fromEntries(keys.map((k) => [k, n(o?.[k])])) as Record<K, number>;
}

export async function getProjectOverview(projectId: string): Promise<ProjectOverviewData> {
  const db = createClient();
  const [res, scurve] = await Promise.all([
    db.rpc("project_overview_summary" as never, { p_project_id: projectId } as never),
    getProjectScurve(db, projectId, "month").catch(() => null),
  ]);
  if (res.error) throw new Error(res.error.message);
  if (!res.data) throw new Error("Project not found or not visible to you");
  const raw = res.data as unknown as ProjectOverviewSummary;
  const summary: ProjectOverviewSummary = {
    ...raw,
    project: { ...raw.project, contract_value: raw.project.contract_value == null ? null : n(raw.project.contract_value), progress: n(raw.project.progress) },
    health: {
      tasks: n(raw.health.tasks),
      delayed_tasks: n(raw.health.delayed_tasks),
      hse_open: n(raw.health.hse_open),
      pending_approvals: n(raw.health.pending_approvals),
      oldest_pending_days: n(raw.health.oldest_pending_days),
    },
    tasks: { total: n(raw.tasks.total), done: n(raw.tasks.done), cancelled: n(raw.tasks.cancelled), overdue: n(raw.tasks.overdue) },
    planning: {
      not_started: n(raw.planning?.not_started),
      in_progress: n(raw.planning?.in_progress),
      blocked: n(raw.planning?.blocked),
      done: n(raw.planning?.done),
      due_14d: n(raw.planning?.due_14d),
      late_start: n(raw.planning?.late_start),
      milestones: raw.planning?.milestones ?? [],
      milestones_overdue: n(raw.planning?.milestones_overdue),
      milestones_total: n(raw.planning?.milestones_total),
    },
    site: {
      units_active: n(raw.site?.units_active),
      last_report_date: raw.site?.last_report_date ?? null,
      days: (raw.site?.days ?? []).map((d) => ({ date: d.date, reports: n(d.reports), workers: n(d.workers) })),
    },
    procurement: {
      prs: numbers(raw.procurement?.prs, ["total", "draft", "in_approval", "approved", "returned"]),
      pos: numbers(raw.procurement?.pos, ["total", "draft", "in_approval", "open", "part_delivered", "delivered", "late"]),
      waiting: numbers(raw.procurement?.waiting, ["count", "oldest_days"]),
    },
    design: {
      drawings: numbers(raw.design?.drawings, ["total", "draft", "in_review", "approved", "rejected"]),
      rfis: numbers(raw.design?.rfis, ["total", "open", "answered", "overdue", "overdue_days"]),
    },
    documents: {
      docs: numbers(raw.documents?.docs, ["total", "draft", "in_review", "approved", "rejected", "overdue", "overdue_days"]),
      submittals: numbers(raw.documents?.submittals, ["total", "in_review", "approved", "revise", "overdue", "overdue_days"]),
      transmittals: numbers(raw.documents?.transmittals, ["sent", "ack_overdue"]),
    },
    qaqc: {
      irs: numbers(raw.qaqc?.irs, ["total", "pending", "passed", "failed"]),
      ncrs: numbers(raw.qaqc?.ncrs, ["total", "open", "open_minor", "open_major", "open_critical", "overdue", "overdue_days", "closed"]),
    },
    hse: {
      incidents: { ...numbers(raw.hse?.incidents, ["total", "open", "serious"]), last_date: raw.hse?.incidents?.last_date ?? null },
      observations: numbers(raw.hse?.observations, ["total", "open"]),
      permits: numbers(raw.hse?.permits, ["total", "in_force", "ending_7d"]),
      toolbox: { ...numbers(raw.hse?.toolbox, ["total", "last_30d"]), last_date: raw.hse?.toolbox?.last_date ?? null },
    },
    cash: raw.cash
      ? {
          certified: n(raw.cash.certified),
          paid: n(raw.cash.paid),
          claims: n(raw.cash.claims),
          vo_approved_count: n(raw.cash.vo_approved_count),
          vo_approved_amount: n(raw.cash.vo_approved_amount),
          vo_pending_count: n(raw.cash.vo_pending_count),
          vo_pending_amount: n(raw.cash.vo_pending_amount),
          latest_claim: raw.cash.latest_claim ? { ...raw.cash.latest_claim, number: n(raw.cash.latest_claim.number) } : null,
        }
      : null,
  };
  const metrics = scurve ? scurveMetrics(scurve) : null;
  const health = assessHealth(
    {
      spi: metrics?.spi ?? null,
      cpi: metrics?.cpi ?? null,
      tasks: summary.health.tasks,
      delayedTasks: summary.health.delayed_tasks,
      hseOpen: summary.health.hse_open,
      oldestPendingDays: summary.health.oldest_pending_days,
      pendingApprovals: summary.health.pending_approvals,
    },
    summary.settings,
  );
  return { summary, scurve, metrics, health, asOf: Date.now() };
}
