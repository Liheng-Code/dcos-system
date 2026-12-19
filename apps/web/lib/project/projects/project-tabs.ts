// The tabs of a post-contract project and the sections of a tender, as the second URL segment
// (/dashboard/projects/[code]/[tab]). Shared by the workspace views and the Ctrl+K palette.

import type { WorkstreamCode } from "@/lib/qs/tender-lifecycle";

export const POSTCONTRACT_TABS = [
  { id: "overview", label: "Overview" },
  { id: "team", label: "Team" },
  { id: "contract", label: "Contract" },
  { id: "boq", label: "BOQ" },
  { id: "variations", label: "Variations" },
  { id: "claims", label: "Claims" },
  // Lists certified/paid claims, not payment vouchers (QS › Payments), so it is not called
  // "Payments" (ADR-QS-001 D4). The id stays "payments" so existing URLs keep working.
  { id: "payments", label: "Certified Claims" },
  // Cost and time on one curve: cost-loaded baseline vs earned, actual and certified (doc 33).
  { id: "scurve", label: "S-Curve" },
  // The bid snapshot taken at award and, for projects awarded in place, the read-only pre-contract record.
  { id: "tender", label: "Tender" },
  { id: "settings", label: "Settings" },
] as const;

export type PostcontractTabId = (typeof POSTCONTRACT_TABS)[number]["id"];

// Sections follow the master pre-contract flow (docs/04-Business-Modules/04-02-Project-Setup/
// 04-02-01-Pre Contract Project/PRE-CONTRACT Project Prompt.md), except that Go / No-Go comes before
// Tender Management: the team and due dates only exist once the Go is decided.
export type TenderSectionId =
  | "registration" | "management" | "go-no-go"
  | "documents" | "technical" | "qs" | "planning" | "procurement" | "commercial" | "risk" | "hse-qaqc"
  | "clarifications" | "compilation" | "approval" | "submission" | "outcome";

export interface TenderSectionDef {
  id: TenderSectionId;
  label: string;
  workstreams?: WorkstreamCode[];
}

/** `ordered` menus are worked through from top to bottom, so their pages are numbered. */
export const TENDER_SECTION_GROUPS: { title: string; ordered: boolean; sections: TenderSectionDef[] }[] = [
  {
    title: "Setup",
    ordered: true,
    sections: [
      { id: "registration", label: "Registration" },
      { id: "go-no-go", label: "Go / No-Go" },
      { id: "management", label: "Tender Management" },
    ],
  },
  {
    title: "Workstreams",
    ordered: false,
    sections: [
      { id: "documents", label: "Tender Documents", workstreams: ["documents"] },
      { id: "technical", label: "Technical Review", workstreams: ["technical_arc", "technical_str", "technical_mep", "technical_bim"] },
      { id: "qs", label: "QS Tendering", workstreams: ["qs_tendering"] },
      { id: "planning", label: "Tender Planning", workstreams: ["planning"] },
      { id: "procurement", label: "Procurement", workstreams: ["procurement"] },
      { id: "commercial", label: "Commercial", workstreams: ["commercial"] },
      { id: "risk", label: "Risk & Opportunity", workstreams: ["risk"] },
      { id: "hse-qaqc", label: "HSE / QAQC", workstreams: ["hse_qaqc"] },
      { id: "clarifications", label: "Clarifications & Addenda", workstreams: ["clarifications"] },
      { id: "compilation", label: "Tender Compilation", workstreams: ["compilation"] },
    ],
  },
  {
    title: "Submit bid",
    ordered: true,
    sections: [
      { id: "approval", label: "Bid Approval" },
      { id: "submission", label: "Submission" },
      { id: "outcome", label: "Tender Outcome" },
    ],
  },
];

export const TENDER_SECTIONS: TenderSectionDef[] = TENDER_SECTION_GROUPS.flatMap((g) => g.sections);

/** What a project can be opened at: its tabs (post-contract) or sections (tender), plus Team. */
export function projectDestinations(projectType: string): { id: string; label: string }[] {
  return projectType === "tender"
    ? [...TENDER_SECTIONS.map((s) => ({ id: s.id, label: s.label })), { id: "team", label: "Team" }]
    : POSTCONTRACT_TABS.map((t) => ({ id: t.id, label: t.label }));
}
