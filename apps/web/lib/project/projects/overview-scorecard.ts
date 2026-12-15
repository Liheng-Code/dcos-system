// Discipline scorecard for the project Overview cockpit (doc 02-01-00-02, block C, phase O4). Pure logic:
// one row per discipline with a colour, a one-line reason and where to go. The limits are the All Projects
// health limits (portfolio_health_settings), so a project's colours here match the All Projects dashboard.

import { worst, type Rag } from "@/lib/portfolio-health";
import type { ProjectOverviewData } from "@/lib/project/projects/overview-summary-service";

export type DisciplineKey =
  | "planning" | "site" | "commercial" | "cost" | "procurement"
  | "design" | "documents" | "qaqc" | "hse";

export interface ScorecardRow {
  key: DisciplineKey;
  label: string;
  /** rated: has records and a colour (rag may still be null = "not rated"); not_started: no records yet. */
  state: "rated" | "not_started" | "no_access";
  rag: Rag | null;
  reason: string;
  /** A tab of this project, or a module page (the caller selects the project first). */
  target: { tab: string } | { href: string };
}

const DAY_MS = 86_400_000;
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Higher is worse: at or above the limit. */
const high = (v: number, amber: number, red: number): Rag => (v >= red ? "red" : v >= amber ? "amber" : "green");

export function buildScorecard(data: ProjectOverviewData): ScorecardRow[] {
  const { summary: s, metrics: m, scurve, health, asOf } = data;
  const lim = s.settings;
  /** Anything overdue is at least amber; overdue for as long as the red approval limit is red. */
  const ageRag = (count: number, days: number): Rag =>
    count <= 0 ? "green" : days >= lim.approval_days_red ? "red" : "amber";

  const rows: ScorecardRow[] = [];
  const add = (r: ScorecardRow) => rows.push(r);
  const off = (key: DisciplineKey, label: string, target: ScorecardRow["target"], reason: string) =>
    add({ key, label, state: "not_started", rag: null, reason, target });

  // Planning: any overdue task or milestone is amber; an overdue share of open tasks at the red delayed-task limit is red
  {
    const p = s.planning;
    const total = p.done + p.in_progress + p.blocked + p.not_started;
    const target = { href: "/dashboard/planning/gantt" };
    if (total === 0) off("planning", "Planning", target, "No programme yet");
    else {
      const open = Math.max(0, total - p.done);
      const share = open > 0 ? (s.tasks.overdue / open) * 100 : 0;
      const rag = worst(
        s.tasks.overdue > 0 ? worst("amber", high(share, lim.delayed_pct_amber, lim.delayed_pct_red)) : "green",
        p.milestones_overdue > 0 ? "amber" : "green",
      );
      const bits: string[] = [];
      if (s.tasks.overdue > 0) bits.push(`${plural(s.tasks.overdue, "task")} overdue`);
      if (p.milestones_overdue > 0) bits.push(`${plural(p.milestones_overdue, "milestone")} overdue`);
      add({ key: "planning", label: "Planning", state: "rated", rag, target,
        reason: bits.length ? bits.join(", ") : `${p.done} of ${total} tasks done, none overdue` });
    }
  }

  // Site: days since the last daily report while reporting units are active
  {
    const site = s.site;
    const target = { href: "/dashboard/site/daily-reporting" };
    if (site.units_active === 0 && !site.last_report_date) off("site", "Site", target, "No daily reports yet");
    else {
      const ago = site.last_report_date ? Math.round((asOf - new Date(site.last_report_date).getTime()) / DAY_MS) : null;
      const rag: Rag = site.units_active === 0 ? "green" : ago == null || ago > 7 ? "red" : ago > 2 ? "amber" : "green";
      add({ key: "site", label: "Site", state: "rated", rag, target,
        reason: ago == null ? "Units active but no report yet" : ago <= 0 ? "Reported today" : `Last report ${plural(ago, "day")} ago` });
    }
  }

  // Commercial: needs claims access; contract value not set is amber
  {
    const c = s.cash;
    const target = { tab: "commercial" };
    if (!c) add({ key: "commercial", label: "Commercial", state: "no_access", rag: null, reason: "No access to claims", target });
    else if (!s.project.contract_value && c.claims === 0 && c.vo_approved_count + c.vo_pending_count === 0)
      off("commercial", "Commercial", target, "No contract value, claim or VO yet");
    else if (!s.project.contract_value)
      add({ key: "commercial", label: "Commercial", state: "rated", rag: "amber", reason: "Contract value not set", target });
    else {
      const certPct = Math.round((c.certified / s.project.contract_value) * 100);
      add({ key: "commercial", label: "Commercial", state: "rated", rag: "green", target,
        reason: `${certPct}% certified${c.vo_pending_count ? `, ${plural(c.vo_pending_count, "VO")} pending` : ""}` });
    }
  }

  // Cost: the CPI colour from the health rules; budget but no progress yet = not rated
  {
    const budget = Number(scurve?.meta.budget_total ?? 0);
    const target = { href: "/dashboard/qs/evm" };
    if (!m || (budget <= 0 && m.bac <= 0)) off("cost", "Cost", target, "No budget yet");
    else if (m.cpi == null) add({ key: "cost", label: "Cost", state: "rated", rag: null, reason: "No cost or progress yet", target });
    else add({ key: "cost", label: "Cost", state: "rated", rag: health.cost, reason: `CPI ${m.cpi.toFixed(2)}`, target });
  }

  // Procurement: late deliveries are amber; requests waiting for approval on the approval-age limits
  {
    const pr = s.procurement;
    const target = { href: "/dashboard/procurement/pr" };
    if (pr.prs.total + pr.pos.total === 0) off("procurement", "Procurement", target, "No requests or orders yet");
    else {
      const waitRag = pr.waiting.count > 0 ? high(pr.waiting.oldest_days, lim.approval_days_amber, lim.approval_days_red) : "green";
      const rag = worst(pr.pos.late > 0 ? "amber" : "green", waitRag);
      const bits: string[] = [];
      if (pr.pos.late > 0) bits.push(`${pr.pos.late} late deliver${pr.pos.late === 1 ? "y" : "ies"}`);
      if (pr.waiting.count > 0) bits.push(`${pr.waiting.count} waiting ${plural(pr.waiting.oldest_days, "day")}`);
      add({ key: "procurement", label: "Procurement", state: "rated", rag, target,
        reason: bits.length ? bits.join(", ") : `${pr.pos.delivered} of ${pr.pos.total} orders delivered` });
    }
  }

  // Design: overdue RFIs on the approval-age limits
  {
    const d = s.design;
    const target = { href: "/dashboard/design" };
    if (d.drawings.total + d.rfis.total === 0) off("design", "Design", target, "No drawings or RFIs yet");
    else add({ key: "design", label: "Design", state: "rated", rag: ageRag(d.rfis.overdue, d.rfis.overdue_days), target,
      reason: d.rfis.overdue > 0
        ? `${plural(d.rfis.overdue, "RFI")} overdue, up to ${plural(d.rfis.overdue_days, "day")}`
        : `${d.drawings.approved} of ${d.drawings.total} drawings approved, ${d.rfis.open} RFIs open` });
  }

  // Document control: documents and submittals overdue with the consultant; transmittals not acknowledged
  {
    const d = s.documents;
    const target = { href: "/dashboard/documents" };
    if (d.docs.total + d.submittals.total + d.transmittals.sent === 0) off("documents", "Document control", target, "No documents yet");
    else {
      const overdue = d.docs.overdue + d.submittals.overdue;
      const days = Math.max(d.docs.overdue_days, d.submittals.overdue_days);
      const rag = worst(ageRag(overdue, days), d.transmittals.ack_overdue > 0 ? "amber" : "green");
      const bits: string[] = [];
      if (overdue > 0) bits.push(`${overdue} overdue with consultant, up to ${plural(days, "day")}`);
      if (d.transmittals.ack_overdue > 0) bits.push(`${plural(d.transmittals.ack_overdue, "transmittal")} not acknowledged`);
      add({ key: "documents", label: "Document control", state: "rated", rag, target,
        reason: bits.length ? bits.join(", ") : `${d.docs.in_review + d.submittals.in_review} of ${d.docs.total + d.submittals.total} in review, none overdue` });
    }
  }

  // QA/QC: an open critical NCR is red; overdue NCRs on the approval-age limits
  {
    const q = s.qaqc;
    const target = { href: "/dashboard/qaqc" };
    if (q.irs.total + q.ncrs.total === 0) off("qaqc", "QA/QC", target, "No inspections or NCRs yet");
    else {
      const rag = worst(q.ncrs.open_critical > 0 ? "red" : "green", ageRag(q.ncrs.overdue, q.ncrs.overdue_days), q.ncrs.open_major > 0 ? "amber" : "green");
      const bits: string[] = [];
      if (q.ncrs.open_critical > 0) bits.push(`${q.ncrs.open_critical} critical NCR open`);
      if (q.ncrs.overdue > 0) bits.push(`${plural(q.ncrs.overdue, "NCR")} overdue`);
      if (!bits.length && q.ncrs.open > 0) bits.push(`${plural(q.ncrs.open, "NCR")} open`);
      add({ key: "qaqc", label: "QA/QC", state: "rated", rag, target,
        reason: bits.length ? bits.join(", ") : `${q.irs.passed} of ${q.irs.total} inspections passed` });
    }
  }

  // HSE: the open-incident colour from the health rules; days since the last incident as the reason
  {
    const h = s.hse;
    const target = { href: "/dashboard/hse" };
    if (h.incidents.total + h.observations.total + h.permits.total + h.toolbox.total === 0) off("hse", "HSE", target, "No HSE records yet");
    else {
      const since = h.incidents.last_date ? Math.max(0, Math.round((asOf - new Date(h.incidents.last_date).getTime()) / DAY_MS)) : null;
      add({ key: "hse", label: "HSE", state: "rated", rag: health.hse, target,
        reason: h.incidents.open > 0
          ? `${plural(h.incidents.open, "incident")} open`
          : since == null ? "No incident recorded" : `${plural(since, "day")} without incident` });
    }
  }

  return rows;
}
