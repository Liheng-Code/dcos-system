# DCOS - Module 02-06 Procurement

## Document 14 - PR Workflow Integration Implementation Plan

| Field | Value |
| --- | --- |
| Document Code | DCOS-MOD-04-11-PROC-14 |
| Version | R0 |
| Status | Proposed - for review; not implemented |
| Date | 2026-12-04 |
| Related Documents | [03 Workflow Diagram](../02-06-00-Module-Wide/02-06-00-03-Workflow-Diagram.md), [07 Permission Matrix](../02-06-00-Module-Wide/02-06-00-07-Permission-Matrix.md), [PR Integrated Workflow Visual](02-06-03-14-PR-Procurement-Integrated-Workflow.html) |

---

## 1. Purpose

Close the gaps between the recommended programme-to-site PR workflow and the current DCOS Procurement implementation. The plan adds explicit PR ownership, independent budget verification and approval, reliable notifications, and a schedule-derived PR submission target while preserving the existing PR, RFQ, PO and receiving capabilities.

This document is a design and implementation plan only. The workflow below is not yet a system guarantee. Project roles, financial limits and timing defaults require business approval before implementation.

## 2. Current State

The current application already supports:

- PR creation and submission, budget review, approval, return, rejection and cancellation.
- RFQ creation from an approved PR, supplier quotation capture, evaluation and award.
- Award producing a draft PO, followed by PO approval, issue and goods receipt.
- A Procurement Package Plan that derives `required_on_site` and `order_by` from linked unfinished tasks, site buffer and package lead time.

Current gaps relevant to this plan:

- PR actions are permission-based. No named current assignee or per-PR approval route is stored.
- Budget confirmation currently records the same actor as verifier and approver, so the recommended QS check and separate final approval are not enforced as distinct actions.
- The Package Plan does not calculate `pr_submit_by`. Its `order_by` is the supplier order target, not the PR submission deadline.
- The PR submission notification currently targets `approved_by`, which is not yet populated when the PR is first submitted. Notifications need to follow the active workflow assignment.
- The current `procurement_approval_bands` authority is used for PO approvals. PR value bands and over-budget approval rules need explicit confirmation rather than being inferred from PO rules.

The existing Module 02-06 documents include broader target-state requirements. This plan is narrowly scoped to PR timing, assignment, budget verification, approval and handoff. It does not claim that all requirements in Documents 03 or 07 are already implemented.

## 3. Target Operating Model

### 3.1 Roles

| Role | Responsibility in the proposed PR workflow |
| --- | --- |
| Discipline requester / package owner | Creates the draft; provides technical scope, quantity, BOQ/WBS/task reference, justification and required-on-site date. |
| Procurement Officer / buyer | Reviews the draft for procurement completeness, confirms package/sourcing approach and submits it into QS review. Owns RFQ, quote evaluation workflow and PO preparation/issue. |
| QS / Cost Engineer | Independently verifies BOQ linkage, quantities, budget availability and budget confirmation evidence. Does not perform the final PR approval in the normal route. |
| Project Manager or delegated approval authority | Approves or returns the verified PR within the approved authority limit. Must be different from the requester, PR submitter and budget verifier. |
| Storekeeper / receiving site team | Records receipt and inspection outcome against the issued PO before materials are released to the work area. |

Role assignment is configurable per project/company. The table above is a recommended default, not a hard-coded universal organization chart.

### 3.2 Status and handoff model

```mermaid
stateDiagram-v2
  [*] --> draft: Discipline requester creates
  draft --> submitted: Procurement Officer validates and submits
  submitted --> returned: Return with reason
  returned --> draft: Requester corrects and resubmits
  submitted --> under_budget_review: Route to assigned QS
  under_budget_review --> returned: QS requests correction
  under_budget_review --> pending_approval: QS verifies budget
  pending_approval --> returned: Approver requests correction
  pending_approval --> approved: Authorized approver decides
  submitted --> rejected: Reject with reason
  under_budget_review --> rejected: Reject with reason
  pending_approval --> rejected: Reject with reason
  approved --> closed: Close when no further procurement action is required
```

`pending_approval` is a proposed aggregate PR status to make the separation between QS verification and final approval visible. Confirm the label and compatibility with existing status consumers before adding it. All status changes remain server-authoritative through transactional RPCs; clients must not update workflow status directly.

After PR approval, the assigned buyer receives the next-action task to create an RFQ. The existing RFQ award flow produces a draft PO. PO approval and supplier issue remain separate controls.

## 4. Schedule-Driven PR Timing

### 4.1 Date definitions

Use distinct dates to avoid confusing when the site needs an item with when Procurement must start work:

1. `planned_task_start`: first scheduled start of unfinished linked work.
2. `required_on_site`: `planned_task_start - site_buffer`.
3. `order_by`: `required_on_site - supplier_lead_time`.
4. `pr_submit_by`: `order_by - internal_pr_to_po_allowance`.

The formula is:

```text
PR submit-by = planned task start
               - site buffer
               - confirmed supplier lead time
               - internal PR-to-PO processing allowance
```

`required_date` on the PR continues to mean the requested on-site need date. Do not overload it to store the PR submission deadline.

### 4.2 Configuration and calendar rules

- Retain package-specific supplier lead time where present; retain the Planning materials-feed fallback where absent.
- Add a configurable internal PR-to-PO allowance. Proposed initial default: **10 working days**, subject to Procurement and project-team approval. This is a starting assumption, not a company policy or supplier commitment.
- Calculate the internal allowance using the selected project's working calendar. Clarify whether supplier/package lead time is calendar days or working days and store/display the unit consistently.
- Allow project-level overrides and, if needed, package-level overrides. Record the source of each value in the plan output (package, project setting or default).
- Recalculate derived dates when schedule dates, site buffer, package lead time or allowance settings change. Do not rewrite an approved PR's submitted/required dates silently; show a variance and require an auditable update or change action.

### 4.3 Package Plan output

Add to the existing Package Plan output/UI:

- Internal cycle allowance and its source.
- `pr_submit_by` and whether that date is overdue, due soon, planned or covered.
- Current PR status, required-on-site date, submitted timestamp and assigned current owner.
- A clear distinction between `PR submit-by` and `order-by`.

The current package coverage is package-level and based on PR presence and required date. Before treating `covered` as proof of full demand coverage, assess whether linked quantities/BOQ lines are fully covered; partial-quantity coverage is a follow-up requirement if the existing package-level calculation cannot represent it safely.

## 5. Assignment, Approvals and Notifications

### 5.1 Proposed workflow data

Use project-configurable routing rules and immutable per-PR action history. Suggested logical records:

- **PR workflow rules:** project/company scope, sequence, step key, eligible role, optional value range, SLA, fallback role and active dates.
- **PR workflow steps:** PR id, step key/sequence, assigned user (nullable when role queue is used), assigned role, status, due date, acted-by, acted-at and decision reason.

The exact table names and migration shape are subject to database review. Avoid a single `assigned_to` field on `procurement_prs` as the only model: the PR needs multiple sequential owners and a durable record of each decision/reassignment.

### 5.2 Permissions and separation of duties

- Enable discipline requester roles to create/edit drafts within their project/WBS/discipline scope; do not grant them approval rights by default.
- Keep Procurement Officer permissions for completeness review, submission, RFQ and PO preparation.
- Add an explicit budget-verification permission, or a separately modeled workflow action, so QS verification is not represented as final approval.
- Configure PR approval limits/authority independently from PO approval bands until the business confirms they should share the same thresholds.
- Enforce the active assigned step, required permission, project scope and value authority in the database RPC, not only by hiding UI buttons.
- Prevent the requester, submitter and budget verifier from final approval. Require reason codes/text for return, rejection, cancellation and exceptional approval.
- Treat a budget override as an exception path: require documented reason, elevated authority and audit record. Do not retain a routine direct-approve path that silently bypasses verification.

### 5.3 Notifications and queues

- On draft submission, notify the assigned Procurement intake owner/role queue.
- When Procurement routes the PR to QS, notify the assigned QS verifier.
- After QS verification, notify the assigned final approver.
- On return/rejection/approval, notify the requester and Procurement owner with the decision reason and next action.
- On approval, create/notify the buyer's RFQ action. Do not automatically issue an RFQ or PO; supplier choice, deadline and award remain controlled actions.
- Provide an "Assigned to me" queue with status, due date, age, project, amount and next action.
- Add reminders/escalation rules for overdue steps. Make recipients follow the active assignment rather than `approved_by` or a generic role permission.

## 6. Proposed Implementation Phases

### Phase 0 - Business decisions

Confirm the role model, who may originate a PR draft, value bands/approval authority, budget override policy, internal processing allowance, working-day calendar, escalation SLA and project-level defaults. These decisions block reliable assignment and deadline calculations.

### Phase 1 - Workflow assignment and independent checks

Add routing configuration and PR action history; add the distinct QS verification and final-approval step; update server RPCs, status constraints, RLS, permissions and notifications. Backfill active PRs safely and provide an unassigned queue for records without a resolvable named owner. Keep returns editable and rejection terminal.

### Phase 2 - Programme-derived PR deadline

Extend the existing package-plan calculation/service to output `pr_submit_by`, using the project calendar and configurable allowance. Add due/overdue/late labels and preserve the existing order-by and supplier lead-time values. Add tests for weekends, holidays, package overrides and missing schedule/lead-time data.

### Phase 3 - User workflow and handoff

Add requester draft access, assigned-action queues, step history/timeline, next-action links from PR approval to RFQ creation, and the added date/owner columns in Package Plan. Verify the PO-to-receiving path continues to work without changing existing RFQ award semantics.

### Phase 4 - Controlled rollout

Enable by project or feature flag. Monitor unassigned/overdue steps and PRs submitted after their target. Compare calculated deadlines against Procurement's actual cycle times and tune defaults before enabling broadly.

## 7. Acceptance Criteria

- A discipline requester can create a scoped draft but cannot approve it.
- A PR submission creates a visible assigned Procurement action; no named recipient is silently assumed.
- QS verification and final approval are separate recorded decisions by different users.
- Only the current assigned actor with the necessary permission can complete a workflow step; unauthorized direct status writes fail at the database layer.
- Return requires a reason, preserves the PR for correction and supports resubmission; rejection requires a reason and is terminal.
- Approval notifies the buyer responsible for creating the RFQ; award still creates the existing draft PO.
- PR submit-by is distinct from required-on-site and order-by, uses the configured project calendar, and recalculates predictably when schedule/settings change.
- Notifications target the active assignee and requester as appropriate; missing assignments are visible and escalated.
- Audit history records assignment/reassignment, decisions, reasons, timestamps and override use.
- Existing approved PRs remain selectable by RFQs; existing PO approval-band, award, goods-receipt and invoice-match tests continue passing.

## 8. Risks and Decisions Required

| Decision / risk | Recommendation |
| --- | --- |
| Internal PR-to-PO allowance | Start with configurable 10 working days for pilot only; validate against actual project cycle times. |
| PR originator vs formal submitter | Discipline creates the draft; Procurement validates and submits to QS review. Confirm role permissions and WBS scope. |
| PR approval authority | Define PR-specific value bands and over-budget escalation; do not assume PO bands apply. |
| Workday semantics | Use the project calendar for internal processing; explicitly define supplier lead-time units. |
| Existing submitted PRs | Backfill to the safest active step; leave unresolved records in a visible unassigned queue. Do not auto-approve or change historical decisions. |
| Package coverage | Confirm whether package-level PR presence accurately reflects required quantity; show partial/unverified coverage rather than false "covered" status. |
| Legacy workflow docs | Documents 03 and 07 contain target-state controls beyond current code. Reconcile them after this plan is approved; do not interpret their aspirational controls as already deployed. |

## 9. Verification Plan

- Pure tests for route resolution, eligible assignees, segregation of duties, return/resubmit, rejection terminality and SLA escalation.
- SQL acceptance tests in rolled-back transactions for RPC permissions, active-step enforcement, SoD, audit history, status transitions and backfill behavior.
- Date-rule tests covering project work calendars, package/project/default lead sources, calendar-vs-working-day semantics and changed task starts.
- Component tests for requester draft, assigned-action queue, decision reasons and package-plan deadline labels.
- End-to-end test: schedule task -> package plan -> discipline draft -> Procurement submit -> QS verify -> approver approves -> buyer RFQ -> awarded draft PO -> PO approval/issue -> receipt.

No production database action is part of this plan. Migration application and promotion follow the repository's existing local-only and release procedures.

## 10. As-Built References

- [Procurement architecture map](../../../../.claude/skills/dcos-architecture/references/procurement.md)
- [Planning architecture map](../../../../.claude/skills/dcos-architecture/references/planning.md)
- [PR transitions](../../../../apps/web/lib/procurement/procurement-transitions.ts)
- [PR detail and actions](../../../../apps/web/components/procurement/pr-detail.tsx)
- [Budget confirmation form](../../../../apps/web/components/procurement/budget-confirmation-form.tsx)
- [Package Plan UI](../../../../apps/web/components/procurement/package-plan.tsx)
- [Package Plan calculation](../../../../supabase/migrations/20261104171124_procurement_package_plan.sql)
- [Seeded Procurement permissions](../../../../supabase/migrations/20260531000015_seed_procurement_permissions.sql)
- [Standalone workflow visual](02-06-03-14-PR-Procurement-Integrated-Workflow.html)
