import { isSubmittedOrLater, type TenderStage, type Workstream } from "@/lib/qs/tender-lifecycle";
import { TENDER_SECTIONS, type TenderSectionDef, type TenderSectionId } from "./project-tabs";

// Where a tender stands, for the tender page's bar: the state of each page and the one next step.

export type TenderPageState = "done" | "active" | "todo" | "na";

export interface TenderProgressDetails {
  tender_stage: TenderStage;
  go_no_go_decision: "go" | "no_go" | null;
  bid_approved_at: string | null;
  submitted_at: string | null;
}

type WorkstreamProgress = Pick<Workstream, "code" | "required" | "status" | "owner_id">;

/** Tender Management is done once every required workstream has an owner. */
export function teamAssigned(workstreams: WorkstreamProgress[]): boolean {
  const required = workstreams.filter((w) => w.required);
  return required.length > 0 && required.every((w) => w.owner_id);
}

export function tenderPageState(def: TenderSectionDef, details: TenderProgressDetails, workstreams: WorkstreamProgress[]): TenderPageState {
  const stage = details.tender_stage;
  if (def.workstreams) {
    const rows = workstreams.filter((w) => def.workstreams!.includes(w.code));
    const required = rows.filter((w) => w.required);
    if (rows.length && !required.length) return "na";
    if (required.length && required.every((w) => w.status === "completed")) return "done";
    if (required.some((w) => w.status !== "not_started")) return "active";
    return "todo";
  }
  switch (def.id) {
    case "registration": return "done";
    case "management":
      if (stage === "closed") return "na";
      if (!tenderPreparationReached(details)) return "todo";
      return isSubmittedOrLater(stage) || teamAssigned(workstreams) ? "done" : "active";
    case "go-no-go": return details.go_no_go_decision ? "done" : ["review", "go_no_go"].includes(stage) ? "active" : "todo";
    case "approval": return details.bid_approved_at ? "done" : ["internal_review", "approval"].includes(stage) ? "active" : "todo";
    case "submission": return details.submitted_at ? "done" : details.bid_approved_at ? "active" : "todo";
    case "outcome": return ["awarded", "unsuccessful"].includes(stage) ? "done" : ["submitted", "awaiting_result"].includes(stage) ? "active" : "todo";
    default: return "todo";
  }
}

/** The tender has its Go decision, so preparation has begun. For a closed tender: it had a Go before it closed. */
export function tenderPreparationReached(details: Pick<TenderProgressDetails, "tender_stage" | "go_no_go_decision">): boolean {
  if (details.tender_stage === "closed") return details.go_no_go_decision === "go";
  return !["opportunity", "review", "go_no_go"].includes(details.tender_stage);
}

/**
 * Whether the Workstreams menu shows: from the Go decision, once Tender Management is done. Work that has
 * started keeps it open, so a missing owner never hides a page a team is using.
 */
export function tenderWorkOpen(details: TenderProgressDetails, workstreams: WorkstreamProgress[]): boolean {
  if (!tenderPreparationReached(details)) return false;
  return details.tender_stage !== "tendering" || teamAssigned(workstreams) || workstreams.some((w) => w.required && w.status !== "not_started");
}

export type TeamStep = "required" | "owner" | "due";

/** Where the user is in Tender Management: check the ticks, choose owners, check the due dates. Null once all are filled. */
export function teamStep(workstreams: Pick<Workstream, "required" | "owner_id" | "due_date">[]): TeamStep | null {
  const required = workstreams.filter((w) => w.required);
  if (!required.some((w) => w.owner_id)) return "required";
  if (!required.every((w) => w.owner_id)) return "owner";
  return required.every((w) => w.due_date) ? null : "due";
}

/** Whether the Submit bid menu shows: once every required workstream is completed, and for any tender past Tendering. */
export function tenderSubmitOpen(details: TenderProgressDetails, workstreams: WorkstreamProgress[]): boolean {
  if (!tenderPreparationReached(details)) return false;
  const required = workstreams.filter((w) => w.required);
  return details.tender_stage !== "tendering" || (required.length > 0 && required.every((w) => w.status === "completed"));
}

/** The one thing that moves this tender on, and the page where it is done. Null once the tender is finished. */
export function tenderNextStep(details: TenderProgressDetails, workstreams: WorkstreamProgress[]): { label: string; section: TenderSectionId } | null {
  switch (details.tender_stage) {
    case "opportunity": return { label: "Start the initial review", section: "go-no-go" };
    case "review": return { label: "Score the review", section: "go-no-go" };
    case "go_no_go": return { label: "Decide Go / No-Go", section: "go-no-go" };
    case "tendering": {
      const required = workstreams.filter((w) => w.required);
      const done = required.filter((w) => w.status === "completed").length;
      if (!required.length) return { label: "Set up tender preparation", section: "management" };
      if (!teamAssigned(workstreams)) return { label: "Assign the workstream owners", section: "management" };
      const open = TENDER_SECTIONS.find((s) => required.some((w) => w.status !== "completed" && s.workstreams?.includes(w.code)));
      if (open) return { label: `Finish ${open.label} (${done} of ${required.length} workstreams done)`, section: open.id };
      return { label: "Submit for internal review", section: "approval" };
    }
    case "internal_review":
    case "approval":
      return details.bid_approved_at
        ? { label: "Record the submission", section: "submission" }
        : { label: "Approve the bid", section: "approval" };
    case "submitted":
    case "awaiting_result":
      return { label: "Record the result", section: "outcome" };
    default: return null;
  }
}
