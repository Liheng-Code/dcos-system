// BOQ to Programme: the four project steps and their live status. Pure, no I/O.
//   ① Link BOQ      BOQ lines linked to activities (suggest, then confirm)
//   ② Check         nothing counted twice, no BOQ change waiting for a decision
//   ③ Generate      activities built from the linked BOQ (or from templates)
//   ④ Requirements  shop drawings, method statements, T&C and coordination the activities need
// A checklist, not a wizard: each step opens the existing page where the work is done. Statuses reuse the programme
// readiness checklist (../readiness/programme-readiness.ts) so both read the same way.

import type { ReconciliationSummary } from "../boq-mapping/reconcile";
import type { ReadinessStep } from "../readiness/programme-readiness";

export interface BoqStepFacts {
  /** BOQ mapping check summary; null when it could not be loaded (no BOQ, or no access). */
  mapping: ReconciliationSummary | null;
  /** BOQ change reviews waiting for a decision. */
  openChangeReviews: number;
  /** BOQ lines that pass every Generate-from-BOQ readiness stage, out of all lines. */
  readiness: { ready: number; total: number } | null;
  /** Activities in the project's programme. */
  activities: number;
  /** Requirement counts by state; null when they could not be loaded. */
  requirements: { missing: number; resubmit: number; in_progress: number; done: number } | null;
}

export interface BoqStepLink { label: string; href: string }

export interface BoqStep extends ReadinessStep {
  /** The step's other pages, after the main action. */
  links: BoqStepLink[];
}

export const BOQ_STEP_HREF = {
  overview: "/dashboard/planning/boq-to-programme",
  suggest: "/dashboard/planning/productivity/boq-mapping",
  linked: "/dashboard/planning/activity-library/quantity-links",
  check: "/dashboard/planning/boq-check",
  generate: "/dashboard/planning/boq-programme",
  templates: "/dashboard/planning/activity-library/generate",
  requirements: "/dashboard/planning/requirements-tracker",
} as const;

const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0);
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function boqSteps(f: BoqStepFacts): BoqStep[] {
  const m = f.mapping;
  // Coverage counts the programme's own BOQ only; mapped lines of other BOQs would inflate it (G11).
  const cov = m?.inScope.byStatus;
  const inScope = m?.inScope.lines ?? 0;
  const linked = cov ? cov.complete + cov.partial + cov.over + cov.converted : 0;
  const fully = linked - (cov?.partial ?? 0);
  const steps: BoqStep[] = [];

  // ① Link BOQ
  steps.push({
    n: 1, key: "link", title: "Link BOQ to activities",
    href: BOQ_STEP_HREF.suggest, action: "Suggested links",
    links: [{ label: "Linked BOQ lines", href: BOQ_STEP_HREF.linked }],
    status: !cov || linked === 0 ? "todo" : cov.unmapped > 0 || cov.partial > 0 ? "attention" : "done",
    detail: !cov || inScope === 0 ? "Needs a BOQ first"
      : linked === 0 ? `None of ${plural(inScope, "BOQ line", "BOQ lines")} linked yet`
      : `${fully} of ${inScope} lines fully linked (${pct(fully, inScope)}%)`
        + (cov.unmapped ? `, ${cov.unmapped} not linked` : "")
        + (cov.partial ? `, ${cov.partial} partly linked` : ""),
  });

  // ② Check
  {
    const twice = m?.byStatus.over ?? 0;
    const paths = m?.byIssue.multiple_paths ?? 0;
    const stale = (m?.byIssue.stale_links ?? 0) + (m?.byIssue.stale_programme ?? 0);
    const problems = twice + paths + stale + f.openChangeReviews;
    const parts = [
      twice && `${twice} counted twice`,
      paths && `${paths} linked more than one way`,
      stale && `${stale} changed in the BOQ since linking`,
      f.openChangeReviews && plural(f.openChangeReviews, "BOQ change to decide", "BOQ changes to decide"),
    ].filter(Boolean);
    steps.push({
      n: 2, key: "check", title: "Check the links",
      href: BOQ_STEP_HREF.check, action: "BOQ mapping check", links: [],
      status: linked === 0 ? "todo" : problems > 0 ? "attention" : "done",
      detail: linked === 0 ? "Link BOQ lines first" : problems > 0 ? parts.join(", ") : "Nothing counted twice, no BOQ changes waiting",
    });
  }

  // ③ Generate
  {
    const r = f.readiness;
    steps.push({
      n: 3, key: "generate", title: "Generate the programme",
      href: BOQ_STEP_HREF.generate, action: "Generate from BOQ",
      links: [{ label: "From templates", href: BOQ_STEP_HREF.templates }],
      status: f.activities > 0 ? "done" : "todo",
      detail: f.activities > 0
        ? `${plural(f.activities, "activity", "activities")} in the programme`
        : r && r.total > 0 ? `No activities yet; ${r.ready} of ${r.total} BOQ lines ready to generate (${pct(r.ready, r.total)}%)`
        : "No activities yet",
    });
  }

  // ④ Requirements
  {
    const q = f.requirements;
    const total = q ? q.missing + q.resubmit + q.in_progress + q.done : 0;
    const open = q ? q.missing + q.resubmit : 0;
    steps.push({
      n: 4, key: "requirements", title: "Track what the work needs",
      href: BOQ_STEP_HREF.requirements, action: "Requirements", links: [],
      status: f.activities === 0 || !q || total === 0 ? "todo" : open > 0 ? "attention" : (q.in_progress > 0 ? "waiting" : "done"),
      detail: f.activities === 0 ? "Generate activities first"
        : !q || total === 0 ? "None linked yet: add shop drawings, method statements and T&C to the activities in the Work Library"
        : `${q.done} of ${total} done`
          + (q.missing ? `, ${q.missing} missing` : "")
          + (q.resubmit ? `, ${q.resubmit} to resubmit` : "")
          + (q.in_progress ? `, ${q.in_progress} in progress` : ""),
    });
  }

  return steps;
}
