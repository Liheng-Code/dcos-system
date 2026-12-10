# WBS Approval and Revision Governance Plan

> **Status:** Core workflow implemented; deployment remains pending  
> **Scope:** WBS structure approval, baseline locking, and controlled revisions

## 1. Purpose

The Work Breakdown Structure (WBS) is the shared project structure used by disciplines and downstream modules. Once approved, its hierarchy and WBS-owned metadata should be a controlled baseline: users can read it and continue execution work, but cannot directly alter the approved definition.

This plan records the approved lifecycle in which a proposed WBS is reviewed by a designated full-access system approver. Any change after approval is raised as an amendment, approved, and applied as a new traceable revision. The core workflow is implemented in the application and additive database migration. It has been verified transactionally against the local database; the migration has not been applied persistently, and deployment is still pending.

The workflow sends in-app alerts to designated approvers on submission and to the requester, project members, and project manager on a decision. Email and Telegram delivery are not included in this implementation.

## 2. Confirmed governance scope

- Freeze the approved WBS definition, including hierarchy, codes, names, discipline, area, cost code, GFA, and other WBS-owned classification fields.
- Keep task execution data mutable under its own permissions. Task progress, assignments, dates, status, and similar operational updates must not be frozen by WBS approval.
- Do not use direct unlock/edit/relock as the revision process. Changes use amendment request → approval → new revision.
- Only a designated full-access system approver can approve an initial WBS baseline or amendment. The requester cannot approve their own submission.

## 3. Current-state gaps

- `supabase/migrations/20260904000001_wbs_lock_backbone.sql` provides per-node `is_locked` behavior and manager bypasses, rather than a project-level approved-baseline lifecycle.
- `supabase/migrations/20260904000002_wbs_tasks_lock_guard.sql` blocks task mutations under locked WBS nodes, contrary to the structure-only lock requirement.
- `supabase/migrations/20260527000009_create_wbs_nodes.sql` has broad authenticated write policies, and the current lock trigger does not cover every structural path, including insertions under locked parents.
- `apps/web/lib/wbs-version-service.ts` uses client-side snapshot/restore writes and best-effort audit logging; it is not an immutable, atomic approval mechanism.
- The WBS Builder exposes a direct lock toggle. Programme revision approvals in `supabase/migrations/20260919000010_revision_approval_workflow.sql` are a useful workflow precedent, but WBS governance should remain its own lifecycle.

## 4. Recommended lifecycle

1. **Draft / initial setup:** authorized WBS editors prepare the structure. Validation checks required fields, unique codes, parent-child consistency, and project ownership.
2. **Submitted:** submission captures a complete proposed snapshot and change summary. The submitted content is frozen while awaiting a decision.
3. **Approved and locked:** approval records the approver and decision, creates the immutable approved revision, and makes that revision the project's active WBS definition.
4. **Amendment draft:** after approval, authorized editors create a separate proposed revision based on the active revision. The active WBS remains unchanged while the amendment is prepared and reviewed.
5. **Approved amendment:** a database transaction verifies the request is still based on the current revision, applies the approved snapshot, increments the revision, and switches the active-revision pointer atomically.
6. **Rejected / withdrawn:** the request and decision remain in history; the active approved WBS is unaffected.

There should be no normal-user unlock path. Corrections follow the same amendment process.

## 5. Data and database enforcement

- Add project-level WBS governance state and revision records, separate from task execution records. Store revision number, base revision, status, full proposed/approved snapshot, reason, change summary, content hash, submitter, approver, timestamps, and decision comments.
- Treat approved snapshots and their decision metadata as append-only. Keep an active-revision pointer per project and prevent stale amendments from applying if another revision has since become active.
- Enforce project membership, editor authority, approver assignment, separation of duties, and lifecycle transitions in the database—not only in the UI.
- Narrow broad `wbs_nodes` write policies. Route locked-baseline transitions and approved application through narrowly authorized database functions; do not retain the current admin/project-manager bypass as a way to edit an approved baseline.
- Cover insert, update, delete, reparent, ordering, and metadata changes. Preserve task execution writes under their existing project/task permissions. Review WBS task triggers and node-delete constraints so a locked structure cannot be removed while tasks remain mutable.
- Use a dedicated, auditable approver assignment or equivalent explicit designation. Existing generic admin permission helpers grant broad access, so they should not alone determine who may approve.
- Record submission, approval, rejection, application, and any migration/repair action in an append-only audit trail. Notify the designated approver on submission and the requester and affected project users on decision/application.

## 6. User experience

- Replace direct lock/unlock controls with a visible lifecycle state: **Draft**, **Pending approval**, **Approved / Locked**, or **Amendment pending**.
- Show the active WBS revision and approval details in the Tree and Builder views.
- In an approved state, keep the WBS read-only and offer **Request amendment** to authorized editors. Capture the reason and impact summary, and provide a reviewable before/after diff.
- Give approvers a queue with project context, revision comparison, submitter, reason, history, and **Approve** / **Reject** actions. Require a comment for rejection.
- Keep task execution actions available independently of WBS structural lock state. Clearly distinguish editable operational values from frozen WBS definition fields.
- Keep loading, permission-denied, stale-revision/conflict, and failure states explicit. Show success only after the database transaction completes.

## 7. Rollout and validation

1. Inventory all WBS writers/readers and classify every `wbs_nodes` field as structural, frozen metadata, derived, or operational before changing policies.
2. Add additive schema, constraints, RLS, database functions, and audit support. Backfill existing projects as Draft or Approved only where an authoritative baseline can be established; do not silently treat an arbitrary current snapshot as formally approved.
3. Update WBS Builder/versioning UI and services to use the governed workflow. Preserve current read paths for dependent modules.
4. Test initial approval, amendment approval, rejection, stale concurrent amendment, self-approval denial, unassigned-admin denial, unauthorized direct DML, insert/reparent/delete bypass attempts, immutable revision history, and task updates under a locked WBS.
5. Verify affected module reads and writes, migration safety, audit records, and notifications on a local Supabase stack before rollout.

## 8. Acceptance criteria

- No user can directly modify the active approved WBS structure or frozen metadata, including through insert, reparent, or direct API/database writes.
- Only an explicitly designated approver with full system access can approve; self-approval is rejected.
- Approved amendments apply atomically as a new revision. Rejection or conflict leaves the active WBS unchanged.
- Tasks and other execution data remain editable according to their normal permissions after WBS approval.
- Every submitted request and decision is attributable and reviewable, and downstream modules continue to resolve the active project WBS.

## 9. Existing requirements to reconcile

The current [WBS functional specification](./02-01-02-02-Functional-Specification.md) allows rename and attribute edits after baseline and names a PM or Project Director as an approver. Those rules differ from the confirmed scope in this plan, which freezes WBS-owned metadata and requires a designated full-access system approver. The [WBS Management Master Prompt](./02-01-02-15-DCOS-WBS-Management-Master-Prompt.md) already describes post-baseline change requests.

This plan is a proposed governance design, not an automatic replacement for those controlled requirements. Reconcile the functional specification, RBAC matrix, database schema, and API reference in a separately approved follow-up before implementation.

## 10. Boundary to confirm during implementation

This plan treats hierarchy, identity, classifications, and GFA as frozen. Derived WBS progress and operational node status should remain outside the structural lock, but their exact ownership and update rules must be verified against current consumers before implementation.
