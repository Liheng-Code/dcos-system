import { describe, expect, it } from "vitest";
import { buildScorecard } from "@/lib/project/projects/overview-scorecard";
import type { ProjectOverviewData, ProjectOverviewSummary } from "@/lib/project/projects/overview-summary-service";
import type { HealthResult } from "@/lib/portfolio-health";

const NOW = Date.UTC(2026, 11, 15);
const daysAgo = (d: number) => new Date(NOW - d * 86_400_000).toISOString().slice(0, 10);

function empty(): ProjectOverviewSummary {
  const z = <K extends string>(...k: K[]) => Object.fromEntries(k.map((x) => [x, 0])) as Record<K, number>;
  return {
    settings: { spi_amber: 0.95, spi_red: 0.85, cpi_amber: 0.95, cpi_red: 0.85, delayed_pct_amber: 10, delayed_pct_red: 25,
      approval_days_amber: 7, approval_days_red: 14, hse_open_amber: 1, hse_open_red: 3 },
    project: { id: "p", status: "awarded", type: "building", currency: "USD", contract_value: null, progress: 0, start_date: null, end_date: null, data_date: null },
    health: z("tasks", "delayed_tasks", "hse_open", "pending_approvals", "oldest_pending_days"),
    tasks: z("total", "done", "cancelled", "overdue"),
    planning: { ...z("not_started", "in_progress", "blocked", "done", "due_14d", "late_start", "milestones_overdue", "milestones_total"), milestones: [] },
    site: { units_active: 0, last_report_date: null, days: [] },
    procurement: { prs: z("total", "draft", "in_approval", "approved", "returned"),
      pos: z("total", "draft", "in_approval", "open", "part_delivered", "delivered", "late"), waiting: z("count", "oldest_days") },
    design: { drawings: z("total", "draft", "in_review", "approved", "rejected"), rfis: z("total", "open", "answered", "overdue", "overdue_days") },
    documents: { docs: z("total", "draft", "in_review", "approved", "rejected", "overdue", "overdue_days"),
      submittals: z("total", "in_review", "approved", "revise", "overdue", "overdue_days"), transmittals: z("sent", "ack_overdue") },
    qaqc: { irs: z("total", "pending", "passed", "failed"),
      ncrs: z("total", "open", "open_minor", "open_major", "open_critical", "overdue", "overdue_days", "closed") },
    hse: { incidents: { ...z("total", "open", "serious"), last_date: null }, observations: z("total", "open"),
      permits: z("total", "in_force", "ending_7d"), toolbox: { ...z("total", "last_30d"), last_date: null } },
    cash: null,
  };
}

const HEALTH: HealthResult = { schedule: null, cost: null, hse: "green", approvals: "green", overall: "green", reasons: [] };
const wrap = (s: ProjectOverviewSummary, health: Partial<HealthResult> = {}): ProjectOverviewData =>
  ({ summary: s, scurve: null, metrics: null, health: { ...HEALTH, ...health }, asOf: NOW });
const row = (d: ProjectOverviewData, key: string) => buildScorecard(d).find((r) => r.key === key)!;

describe("buildScorecard", () => {
  it("marks every discipline not started on an empty project, commercial as no access without claims rights", () => {
    const rows = buildScorecard(wrap(empty()));
    expect(rows).toHaveLength(9);
    expect(rows.filter((r) => r.state === "not_started").map((r) => r.key)).toEqual(
      ["planning", "site", "cost", "procurement", "design", "documents", "qaqc", "hse"]);
    expect(row(wrap(empty()), "commercial").state).toBe("no_access");
  });

  it("rates planning on the overdue share of open tasks and overdue milestones", () => {
    const s = empty();
    s.planning = { ...s.planning, done: 6, in_progress: 4 };
    expect(row(wrap(s), "planning").rag).toBe("green");
    s.tasks.overdue = 1; // 1 of 4 open = 25% → red
    expect(row(wrap(s), "planning").rag).toBe("red");
    s.planning.in_progress = 40; // 1 of 40 open: under the limit, still amber because something is overdue
    expect(row(wrap(s), "planning").rag).toBe("amber");
    s.planning.in_progress = 14; s.tasks.overdue = 0; s.planning.milestones_overdue = 1;
    expect(row(wrap(s), "planning")).toMatchObject({ rag: "amber", reason: "1 milestone overdue" });
  });

  it("rates site on days since the last report while units are active", () => {
    const s = empty();
    s.site = { units_active: 2, last_report_date: daysAgo(1), days: [] };
    expect(row(wrap(s), "site").rag).toBe("green");
    s.site.last_report_date = daysAgo(5);
    expect(row(wrap(s), "site").rag).toBe("amber");
    s.site.last_report_date = daysAgo(8);
    expect(row(wrap(s), "site")).toMatchObject({ rag: "red", reason: "Last report 8 days ago" });
  });

  it("uses the approval-age limits for overdue RFIs, documents and NCRs; a critical NCR is red", () => {
    const s = empty();
    s.design.rfis = { total: 3, open: 2, answered: 1, overdue: 1, overdue_days: 3 };
    expect(row(wrap(s), "design").rag).toBe("amber");
    s.design.rfis.overdue_days = 14;
    expect(row(wrap(s), "design").rag).toBe("red");

    s.documents.transmittals = { sent: 2, ack_overdue: 1 };
    expect(row(wrap(s), "documents").rag).toBe("amber");

    s.qaqc.ncrs = { ...s.qaqc.ncrs, total: 1, open: 1, open_critical: 1 };
    expect(row(wrap(s), "qaqc")).toMatchObject({ rag: "red", reason: "1 critical NCR open" });
  });

  it("procurement: late delivery is amber, a request waiting past the red limit is red", () => {
    const s = empty();
    s.procurement.pos = { ...s.procurement.pos, total: 2, late: 1 };
    expect(row(wrap(s), "procurement").rag).toBe("amber");
    s.procurement.waiting = { count: 1, oldest_days: 20 };
    expect(row(wrap(s), "procurement").rag).toBe("red");
  });

  it("commercial: contract value missing is amber once there is a VO; HSE takes the health colour", () => {
    const s = empty();
    s.cash = { certified: 0, paid: 0, claims: 0, vo_approved_count: 1, vo_approved_amount: 100, vo_pending_count: 0, vo_pending_amount: 0, latest_claim: null };
    expect(row(wrap(s), "commercial")).toMatchObject({ rag: "amber", reason: "Contract value not set" });
    s.hse.incidents = { total: 2, open: 1, serious: 0, last_date: daysAgo(3) };
    expect(row(wrap(s, { hse: "amber" }), "hse")).toMatchObject({ rag: "amber", reason: "1 incident open" });
  });
});
