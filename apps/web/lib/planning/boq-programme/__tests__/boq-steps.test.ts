import { describe, expect, it } from "vitest";
import { boqSteps, type BoqStepFacts } from "../boq-steps";
import type { ReconciliationSummary } from "../../boq-mapping/reconcile";

const summary = (byStatus: Partial<ReconciliationSummary["byStatus"]>, byIssue: ReconciliationSummary["byIssue"] = {}): ReconciliationSummary => {
  const s = { unmapped: 0, partial: 0, complete: 0, over: 0, converted: 0, ...byStatus };
  const lines = s.unmapped + s.partial + s.complete + s.over + s.converted;
  return { lines, byStatus: s, inScope: { lines, byStatus: { ...s } }, byIssue, totals: [] };
};

const base: BoqStepFacts = { mapping: null, openChangeReviews: 0, readiness: null, activities: 0, requirements: null };
const status = (f: BoqStepFacts) => boqSteps(f).map((s) => s.status);

describe("boqSteps", () => {
  it("is all to-do for a project without a BOQ", () => {
    const steps = boqSteps(base);
    expect(steps.map((s) => s.key)).toEqual(["link", "check", "generate", "requirements"]);
    expect(status(base)).toEqual(["todo", "todo", "todo", "todo"]);
    expect(steps[0].detail).toBe("Needs a BOQ first");
  });

  it("flags unlinked and partly linked lines", () => {
    const f = { ...base, mapping: summary({ complete: 6, partial: 1, unmapped: 3 }) };
    const [link, check] = boqSteps(f);
    expect(link.status).toBe("attention");
    expect(link.detail).toBe("6 of 10 lines fully linked (60%), 3 not linked, 1 partly linked");
    expect(check.status).toBe("done");
  });

  it("puts double counting and BOQ changes on the check step", () => {
    const f = { ...base, mapping: summary({ complete: 4, over: 1 }, { stale_links: 2 }), openChangeReviews: 1 };
    const [link, check] = boqSteps(f);
    expect(link.status).toBe("done");
    expect(check.status).toBe("attention");
    expect(check.detail).toBe("1 counted twice, 2 changed in the BOQ since linking, 1 BOQ change to decide");
  });

  it("coverage ignores lines of other BOQs (G11)", () => {
    const m = summary({ complete: 117, partial: 2 });
    m.lines = 143; m.byStatus = { ...m.byStatus, unmapped: 24 };
    const step = boqSteps({ ...base, mapping: m })[0];
    expect(step.detail).toBe("117 of 119 lines fully linked (98%), 2 partly linked");
  });

  it("shows generate readiness until activities exist", () => {
    expect(boqSteps({ ...base, readiness: { ready: 3, total: 4 } })[2].detail).toBe("No activities yet; 3 of 4 BOQ lines ready to generate (75%)");
    const done = boqSteps({ ...base, activities: 12 })[2];
    expect(done.status).toBe("done");
    expect(done.detail).toBe("12 activities in the programme");
  });

  it("rates requirements: missing > in progress > done", () => {
    const req = (r: NonNullable<BoqStepFacts["requirements"]>) => boqSteps({ ...base, activities: 5, requirements: r })[3];
    expect(req({ missing: 2, resubmit: 0, in_progress: 1, done: 3 }).status).toBe("attention");
    expect(req({ missing: 0, resubmit: 0, in_progress: 1, done: 3 }).status).toBe("waiting");
    expect(req({ missing: 0, resubmit: 0, in_progress: 0, done: 3 }).status).toBe("done");
    expect(boqSteps({ ...base, requirements: { missing: 1, resubmit: 0, in_progress: 0, done: 0 } })[3].detail).toBe("Generate activities first");
  });
});
