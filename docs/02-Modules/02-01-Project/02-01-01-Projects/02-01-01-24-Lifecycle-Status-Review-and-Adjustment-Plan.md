# Project Lifecycle Status: Review and Adjustment Plan

- Status: R0.3 draft, 2026-12-19. D2 and D6 decided by the owner; the other decisions are open. The security part of L1 is built on the local database only, not on production. Nothing else is built.
- Reviewed: [DCOS-PM-GOV-001 V1.0, Project Lifecycle & Status Transition Guideline](../../../99-Archive/DCOS_Project_Lifecycle_Status_Transition_Guideline_v1.0.docx) ("the guideline").
- Compared with: the code in the working folder and the local database on 2026-12-19. Production was not checked.
- Pipeline diagram: [00-26-06-20 Project lifecycle status pipeline](../../../00-System/00-26-DCOS-System-Design/00-26-06-Integration-and-Workflow/00-26-06-20-Project-Lifecycle-Status-Pipeline.drawio.svg).

## 1. Answer

**The guideline partly matches DCOS.**

| Part | Match | Why |
|---|---|---|
| Pre-contract, Draft to Awarded | Mostly | DCOS already has a tender pipeline with Go / No-Go, bid approval and a price lock |
| Contract signing | No | Award makes the project post-contract at once |
| Post-contract, Execution to final closure | No | One status, `active`, covers everything until someone picks Completed |
| Archive as a separate status | No | Archiving overwrites the project status |
| Control: who may change status, and proof | Partly | Who may change status is checked by the database (local only, section 3). Proof is still missing |

The direction of the guideline is right. Adopt it after the corrections in section 4, and build it in the phases in section 6.

**Owner decision, 2026-12-19 (D2): Completed means practical completion.** The order after Execution is:

Execution → **Completed** (TOC received) → DLP → Closeout → **Closed** (final account agreed, closure approved) → archive

This keeps the meaning in the current specification, so the guideline changes and the specification does not. The guideline's TAKEN_OVER becomes COMPLETED, and its COMPLETED becomes CLOSED.

## 2. Status mapping

DCOS stores two fields: `projects.project_status` (6 values) and `project_precontract_details.tender_stage` (11 values).

| Guideline status | DCOS today | Gap |
|---|---|---|
| DRAFT | `draft`; tender stage `opportunity` | None |
| ACTIVE (pre-contract) | Tender stages `review`, `go_no_go` | Name clash: DCOS uses `active` for a live project |
| TENDERING | `tendering`, `internal_review`, `approval` | None. DCOS is more detailed |
| SUBMITTED | `submitted` | No proof-of-submission file |
| UNDER_EVALUATION | `awaiting_result` | Name only |
| AWARDED | `awarded` | Award date is recorded, but no award letter is asked for |
| CONTRACT_SIGNING | Missing | Build |
| EXECUTION | `project_status = active` | Name only |
| TAKEN_OVER (now COMPLETED) | `completed` | A label only, no TOC check |
| DLP, CLOSEOUT | Missing | Build |
| COMPLETED (now CLOSED) | Missing for projects; only tenders can be closed | Build |
| NO_BID, CLOSED | `closed` with a text reason; `unsuccessful` for lost | The outcome is not stored as a category |
| ON_HOLD | `on_hold` | No reason or review date, and nothing is blocked |
| CANCELLED | Missing | Build |
| Archive status | `project_status = archived` | Must become its own field |

`pending_approval` exists in DCOS but not in the guideline. Fold it into DRAFT.

## 3. Governance rules check

| Rule | Today | Evidence |
|---|---|---|
| PR-001 One project ID | Met | Code assigned by the database |
| PR-002 Traceable changes | Partly | `audit_events` logs old and new values, but the status buttons ask for no reason |
| PR-003 Go before tendering | Screen only | The database does not check it |
| PR-004 Bid approval and proof | Partly | Approval checked on screen; no proof file |
| PR-005 Award evidence | Not met | Only an award date |
| PR-006 Contract and handover before execution | Partly | The Activate button needs the setup checklist; no signed-contract check |
| PR-007 TOC evidence | Not met | No TOC record |
| PR-008 DLP not closed by date alone | Not built | Only a text field, `dlp_period` |
| PR-009 Approved closure | Not met | There is no closure step; Completed is picked from a list |
| PR-010, 011 Completed and Archived independent | Not met | One field holds both |
| PR-012 Archive approval | Not met | One click |
| PR-013 Archiving keeps history | Met | Archiving only changes the status value |
| PR-014 Reopening keeps history | Partly | The audit log keeps it; there is no reopen request |
| PR-015 No automatic financial settlement | Met | No settlement found that is tied to project status |
| PR-016 Exceptions have an owner | Not met | No exception record |
| PR-017 Addenda traceability | Met | An addendum returns the tender to Tendering; bid revisions are kept |
| PR-018 Admins cannot bypass approval | Not met | See below |

**Most urgent.** The update policies on `projects` and `project_precontract_details` are open to every signed-in user. The gates on screen can therefore be skipped by a direct request. The security part of phase L1 closes this.

**Security part, built locally 2026-12-19** (`supabase/migrations/20261219120000_project_status_guard.sql`, test `supabase/tests/project_status_guard.test.sql`):

- Project status and project manager can be changed by the project's own manager and by roles L0, L1, L2, L3 and PFM. On a tender, anyone who may edit the tender register can also do it. System administrators can too.
- A new project starts as Draft. It becomes post-contract only through an award.
- A tender follows the same stage moves as the screens, with the same permissions. Go needs a Go decision, Approval needs three approved reviews, and Submitted needs management approval. Being an administrator does not replace an approving role.
- The records behind a gate (decision, approval round, approved bid, submission, award date) cannot be edited by hand.
- Other project fields still save as before. The update policies themselves stay open for those fields.

Not covered yet: allowed moves between project statuses, a reason and history for each change. These stay in L1.

## 4. Comments on the guideline (for V1.1)

1. **On Hold is a dead end after award.** Submitted, Under Evaluation, Execution, DLP and Closeout can go On Hold, but the only live stages it can return to are ACTIVE and TENDERING. Change it to: resume to the stage it was paused from.
2. **Cancelled can never be archived.** Archive entry allows only COMPLETED or CLOSED. With D2 it becomes CLOSED or CANCELLED; a Completed project is still in DLP and cannot be archived.
3. **PENDING_ARCHIVE is listed as a project status** in 5.14, 5.15 and section 7, but section 4 says it is an archive status. Remove it from the status matrix.
4. **NO_BID and AWARDED are both a status and an outcome.** Keep No Bid as an outcome only: a No-Go moves straight to CLOSED with outcome NO_BID.
5. **"Client cancelled" has two homes**, CLOSED and CANCELLED. Rule: before award use CLOSED with outcome CLIENT_CANCELLED; after award use CANCELLED.
6. **ACTIVE is a misleading name.** It means "assessment" in the guideline and "live project" in DCOS. Show it as "Assessment".
7. **Internal Review and Bid Approval are not stages in the guideline.** DCOS has both. Keep them as steps inside TENDERING.
8. **PR-008 names DLP_COMPLETED**, which is not in the status list. Reword it to "DLP status cannot become Completed…".
9. **Projects without a tender are not covered.** DCOS also has directly awarded and internal projects. Add DRAFT → CONTRACT_SIGNING (direct award) and DRAFT → EXECUTION (internal).
10. **Sectional taking-over is not covered.** A contract can have several TOCs. Store certificates as a list; the project is COMPLETED when the whole of the works is covered.
11. **"Completed" conflicts with the current specification.** The [Master Prompt](./02-01-01-00-DCOS-Project-Setup-Master-Prompt.md) section 4.3 says COMPLETED is practical completion with DLP running, and CLOSED is after the final account. The guideline says COMPLETED is after the final account, and CLOSED is for tenders only. **Decided (D2): the specification wins.** Change guideline sections 3.1, 4.4, 5.11 to 5.15, 6, 7, 9, 12.1, 13, 14 (PR-007, 009, 010, 011), 15 and 16.
12. **Reopening is missing from the matrix.** Section 12 allows a finished project to return to CLOSEOUT. With D2 this is CLOSED → CLOSEOUT. Add it to section 7.
13. **CLOSED now covers tenders and finished projects.** The outcome tells them apart: a finished project has outcome AWARDED; an ended tender has LOST, NO_BID, WITHDRAWN and so on. Screens and reports must show the outcome beside Closed.

## 5. Recommended design

Keep the tender pipeline and add a matching post-contract pipeline beside it. Do not replace `project_status` in one step: the portfolio dashboards and the licence count read its current values.

| Field | Values | Change |
|---|---|---|
| `tender_stage` | The 11 current values | Keep |
| `contract_stage` | contract_signing, execution, completed, dlp, closeout, closed | New |
| `project_outcome` | pending, awarded, lost, no_bid, withdrawn, client_cancelled, expired | New |
| Hold fields | on hold since, reason, review date | New. The stage is not changed, so resuming is exact |
| Cancel fields | cancelled on, reason, approver | New |
| `archive_status` | active_record, pending_archive, archived | New |
| `lifecycle_status` | The guideline status codes | Calculated from the fields above, never typed |
| `project_status` | The current values | Kept in step by the database until every reader has moved |

Every change goes through **one database function**. It checks the current stage, permission, required fields, evidence and approval, then writes one history row. Direct edits to these fields are refused.

The five tabs on the Projects page stay:

| Tab | Shows |
|---|---|
| Tenders | Draft to Under Evaluation |
| Awarded | Awarded, Contract Signing, Execution |
| On hold | Any paused project, with the stage it will return to |
| Completed | Completed, DLP, Closeout, each with its stage |
| Archived | Closed, cancelled and archived projects, each with an outcome tag |

Status never hides modules or pages: every module stays open for every project. On Hold and Archived block new entries; they do not hide anything.

## 6. Phases

| Phase | Delivers | Done when |
|---|---|---|
| **L0 Agree** | Decisions in section 7; guideline V1.1 with the D2 wording | The owner approves V1.1 |
| **L1 Control** | New fields, transition table, the single change function, history table, closed update policies, existing projects converted | A direct status edit is refused, and every change has a person, time and reason |
| **L2 Hold, cancel, archive** | Reason and review date, resume to the same stage, cancel with approval, archive request and approval, read-only archive, reopen | An archived project still shows its original status |
| **L3 Tender evidence** | Outcome category, proof of submission, award letter, Contract Signing stage | Award and Execution are refused without evidence |
| **L4 Completion and DLP** | Completed needs a TOC; TOC list, DLP dates, defects register, DLP reminders | A passed DLP date sends a reminder and changes nothing |
| **L5 Closeout** | The 20-item checklist, exceptions with owner and date, closure approval, the four side statuses (construction, DLP, financial, contractual) | Closed is refused while a mandatory item is open without an approved exception |
| **L6 Reporting** | Lifecycle counts, closure dashboard, KPIs, remaining notifications | Dashboard counts equal the project list |

Rules for the build:

- L1 comes first. L2 and L3 can then run in either order. L4 comes before L5.
- Migrations only add. `project_status` is not removed in this plan.
- The licence count treats `completed` and `archived` projects as free slots. With D2, projects in DLP and Closeout stay under `completed`, so they keep freeing a slot as they do now. Confirm this is wanted.
- Dashboard attention lists skip `completed` projects today. L4 must bring DLP projects back in, or open defects will not show.
- Reuse what exists: approval chains, `audit_events`, the retention ledger (it already has a DLP completion trigger), the setup checklist, and NCRs as a model for defects.

### Converting existing projects (local numbers)

| Now | Count | Becomes |
|---|---|---|
| Awarded, active | 3 | Execution |
| Awarded, on hold | 2 | Execution, on hold; the reason needs filling in |
| Tender, draft or active | 10 | Follows its tender stage; Draft where it has no tender record |
| Tender, archived | 1 | Closed and archived; outcome from its tender record |

Run the same count on production before L1 is released.

## 7. Decisions needed

| # | Question | Recommendation |
|---|---|---|
| D1 | Replace `project_status`, or add stages beside it? | Add beside it. Dashboards and licensing keep working |
| D2 | What does Completed mean? | **Decided 2026-12-19: practical completion.** Closed is the final status |
| D3 | Where does On Hold return to? | The stage it was paused from |
| D4 | Where do lost and no-bid tenders show? | Archived tab with an outcome tag, as today |
| D5 | Who approves each change? | Section 10 of the guideline as the company default, with changes allowed per project |
| D6 | Start L1 before V1.1 is signed? | **Decided 2026-12-19: yes, for the security part only.** It does not depend on the status names |
