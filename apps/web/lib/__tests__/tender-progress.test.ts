import { describe, expect, it } from "vitest";
import { STAGE_PATH, type TenderStage } from "@/lib/qs/tender-lifecycle";
import { TENDER_SECTIONS } from "@/lib/project/projects/project-tabs";
import { teamStep, tenderNextStep, tenderPageState, tenderPreparationReached, tenderSubmitOpen, tenderWorkOpen, type TenderProgressDetails } from "@/lib/project/projects/tender-progress";

const at = (tender_stage: TenderStage, more: Partial<TenderProgressDetails> = {}): TenderProgressDetails => ({
  tender_stage, go_no_go_decision: null, bid_approved_at: null, submitted_at: null, ...more,
});
const ws = (status: "completed" | "in_progress" | "not_started", required = true, owner_id: string | null = "u1") => ({ code: "qs_tendering" as const, required, status, owner_id });

describe("tenderNextStep", () => {
  it("gives every stage on the path a next step, and finished tenders none", () => {
    for (const s of STAGE_PATH) expect(tenderNextStep(at(s.stage), [])).not.toBeNull();
    for (const s of ["awarded", "unsuccessful", "closed"] as const) expect(tenderNextStep(at(s), [])).toBeNull();
  });

  it("follows the workstreams while tendering, counting only required ones", () => {
    expect(tenderNextStep(at("tendering"), [])?.section).toBe("management");
    expect(tenderNextStep(at("tendering"), [ws("completed"), ws("in_progress")])).toEqual({ label: "Finish QS Tendering (1 of 2 workstreams done)", section: "qs" });
    expect(tenderNextStep(at("tendering"), [ws("in_progress", true, null)])?.section).toBe("management");
    expect(tenderNextStep(at("tendering"), [ws("completed"), ws("in_progress", false)])?.section).toBe("approval");
  });

  it("moves from approval to submission once the bid is approved", () => {
    expect(tenderNextStep(at("approval"), [])?.section).toBe("approval");
    expect(tenderNextStep(at("approval", { bid_approved_at: "2026-12-01" }), [])?.section).toBe("submission");
  });
});

describe("Tender Management", () => {
  const page = TENDER_SECTIONS.find((s) => s.id === "management")!;
  it("waits for the Go, then is done once every required workstream has an owner", () => {
    expect(tenderPageState(page, at("opportunity"), [])).toBe("todo");
    expect(tenderPageState(page, at("tendering"), [ws("in_progress", true, null)])).toBe("active");
    expect(tenderPageState(page, at("tendering"), [ws("in_progress"), ws("in_progress", false, null)])).toBe("done");
  });
});

describe("teamStep", () => {
  it("goes from the ticks to the owners to the due dates, for required workstreams only", () => {
    const row = (owner_id: string | null, due_date: string | null, required = true) => ({ owner_id, due_date, required });
    expect(teamStep([row(null, "2027-01-01"), row("u1", null, false)])).toBe("required");
    expect(teamStep([row("u1", "2027-01-01"), row(null, "2027-01-01")])).toBe("owner");
    expect(teamStep([row("u1", "2027-01-01"), row("u1", null)])).toBe("due");
    expect(teamStep([row("u1", "2027-01-01"), row(null, null, false)])).toBeNull();
  });
});

describe("tenderWorkOpen", () => {
  it("waits for the Go and an owner on every required workstream", () => {
    expect(tenderWorkOpen(at("review"), [ws("completed")])).toBe(false);
    expect(tenderWorkOpen(at("tendering"), [])).toBe(false);
    expect(tenderWorkOpen(at("tendering"), [ws("not_started"), ws("not_started", true, null)])).toBe(false);
    expect(tenderWorkOpen(at("tendering"), [ws("not_started"), ws("not_started", false, null)])).toBe(true);
  });

  it("stays open for work under way and for later stages", () => {
    expect(tenderWorkOpen(at("tendering"), [ws("in_progress"), ws("not_started", true, null)])).toBe(true);
    expect(tenderWorkOpen(at("submitted"), [ws("not_started", true, null)])).toBe(true);
  });
});

describe("tenderSubmitOpen", () => {
  it("waits until every required workstream is completed", () => {
    expect(tenderSubmitOpen(at("go_no_go"), [ws("completed")])).toBe(false);
    expect(tenderSubmitOpen(at("tendering"), [])).toBe(false);
    expect(tenderSubmitOpen(at("tendering"), [ws("completed"), ws("in_progress")])).toBe(false);
    expect(tenderSubmitOpen(at("tendering"), [ws("completed"), ws("not_started", false)])).toBe(true);
  });

  it("stays open for later stages, whatever the workstreams say", () => {
    for (const s of ["internal_review", "approval", "submitted", "unsuccessful"] as const) expect(tenderSubmitOpen(at(s), [ws("in_progress")])).toBe(true);
  });
});

describe("tenderPreparationReached", () => {
  it("is true from Tendering on", () => {
    for (const s of ["opportunity", "review", "go_no_go"] as const) expect(tenderPreparationReached(at(s))).toBe(false);
    for (const s of ["tendering", "internal_review", "approval", "submitted", "awaiting_result", "awarded", "unsuccessful"] as const) expect(tenderPreparationReached(at(s))).toBe(true);
  });

  it("is true for a closed tender only if it had a Go", () => {
    expect(tenderPreparationReached(at("closed"))).toBe(false);
    expect(tenderPreparationReached(at("closed", { go_no_go_decision: "no_go" }))).toBe(false);
    expect(tenderPreparationReached(at("closed", { go_no_go_decision: "go" }))).toBe(true);
  });
});
