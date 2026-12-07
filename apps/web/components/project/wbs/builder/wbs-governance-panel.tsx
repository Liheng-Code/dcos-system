"use client";

import { useMemo, useState } from "react";
import { Check, FileClock, GitCompareArrows, LockKeyhole, Send, ShieldCheck, UserMinus, UserPlus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Json } from "@/lib/supabase/database.types";
import type { WbsRevision } from "@/lib/project/wbs/wbs-governance-service";
import { useWbsGovernance } from "./use-wbs-governance";

type GovernanceState = ReturnType<typeof useWbsGovernance>;

function snapshotNodes(
  revision: WbsRevision | null,
  snapshotOverride?: Json | null,
): Record<string, unknown>[] {
  const snapshot = snapshotOverride ?? revision?.proposed_snapshot;
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) return [];
  const nodes = (snapshot as Record<string, unknown>).nodes;
  return Array.isArray(nodes)
    ? nodes.filter((node): node is Record<string, unknown> => !!node && typeof node === "object" && !Array.isArray(node))
    : [];
}

function revisionDiff(
  revision: WbsRevision | null,
  base: WbsRevision | null,
  currentSnapshot?: Json | null,
) {
  const before = new Map(snapshotNodes(base).map((node) => [String(node.id), node]));
  const after = new Map(snapshotNodes(revision, currentSnapshot).map((node) => [String(node.id), node]));
  let added = 0;
  let removed = 0;
  let changed = 0;
  const details: string[] = [];
  for (const [id, node] of after) {
    const old = before.get(id);
    if (!old) {
      added++;
      details.push(`+ ${String(node.wbs_code ?? "")} ${String(node.wbs_name ?? "")}`.trim());
    } else if (["parent_id", "node_type", "wbs_code", "wbs_name", "discipline", "area_label", "cost_code", "is_below_ground", "is_external_works", "quantities"]
      .some((field) => JSON.stringify(old[field] ?? null) !== JSON.stringify(node[field] ?? null))) {
      changed++;
      const fields: Record<string, string> = {
        parent_id: "parent",
        node_type: "type",
        wbs_code: "code",
        wbs_name: "name",
        discipline: "discipline",
        area_label: "area",
        cost_code: "cost code",
        is_below_ground: "below-ground",
        is_external_works: "external works",
        quantities: "quantities",
      };
      const changedFields = Object.keys(fields).filter(
        (field) => JSON.stringify(old[field] ?? null) !== JSON.stringify(node[field] ?? null),
      );
      details.push(`~ ${String(node.wbs_code ?? "")} ${String(node.wbs_name ?? "")} (${changedFields.map((field) => fields[field]).join(", ")})`.trim());
    }
  }
  for (const [id, node] of before) {
    if (after.has(id)) continue;
    removed++;
    details.push(`− ${String(node.wbs_code ?? "")} ${String(node.wbs_name ?? "")}`.trim());
  }
  return { added, removed, changed, details };
}

export function WbsGovernancePanel({
  state,
  onDraftReady,
  currentDraftSnapshot,
}: {
  state: GovernanceState;
  onDraftReady: () => void;
  currentDraftSnapshot: Json | null;
}) {
  const {
    governance,
    revisions,
    draftRevision,
    pendingRevision,
    isApprover,
    isAdmin,
    admins,
    approverIds,
    loading,
    actions,
  } = state;
  const [reason, setReason] = useState("");
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [selectedAdminId, setSelectedAdminId] = useState("");

  const activeRevision = useMemo(
    () => revisions.find((revision) => revision.id === governance?.active_revision_id) ?? null,
    [governance?.active_revision_id, revisions],
  );
  const reviewRevision = draftRevision ?? pendingRevision;
  const baseRevision = useMemo(() => (
    reviewRevision?.base_revision_id
      ? revisions.find((revision) => revision.id === reviewRevision.base_revision_id) ?? null
      : null
  ), [reviewRevision, revisions]);
  const diff = useMemo(
    () => revisionDiff(
      reviewRevision,
      baseRevision,
      draftRevision ? currentDraftSnapshot : null,
    ),
    [reviewRevision, baseRevision, currentDraftSnapshot, draftRevision],
  );

  async function runAction(action: () => Promise<boolean>, after?: () => void) {
    setBusy(true);
    try {
      if (await action()) {
        setReason("");
        setComment("");
        after?.();
      }
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return <div className="rounded-lg border border-border bg-card p-3 text-sm text-muted-foreground">Loading WBS approval state…</div>;
  }
  if (state.hasError) {
    return (
      <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
        WBS approval state could not be loaded. Structural edits are disabled until governance can be verified.
      </div>
    );
  }

  return (
    <section className="rounded-lg border border-border bg-card p-3" aria-label="WBS approval and revision">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-2">
          {governance ? (
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-status-ontrack-fg" />
          ) : pendingRevision ? (
            <FileClock className="mt-0.5 h-4 w-4 shrink-0 text-status-atrisk-fg" />
          ) : (
            <LockKeyhole className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
          )}
          <div className="min-w-0">
            <h2 className="text-sm font-semibold">
              {governance
                ? `Approved WBS baseline · Revision ${governance.active_revision_number}`
                : pendingRevision
                  ? `WBS revision ${pendingRevision.revision_number} awaiting approval`
                  : draftRevision
                    ? `Amendment draft · Revision ${draftRevision.revision_number}`
                    : "WBS baseline not approved"}
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {governance
                ? "Structure and quantities are frozen. Task execution and operational status remain editable."
                : pendingRevision
                  ? "Structural changes are paused until this submission is decided."
                  : draftRevision
                    ? "Changes are staged in this draft; the approved WBS remains unchanged until approval."
                    : "The WBS can be edited until its initial baseline is submitted for approval."}
            </p>
            {reviewRevision && (
              <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                <GitCompareArrows className="h-3.5 w-3.5" />
                <span>{diff.added} added</span><span>·</span><span>{diff.changed} changed</span><span>·</span><span>{diff.removed} removed</span>
                <span className="ml-1">Reason: {reviewRevision.reason}</span>
              </p>
            )}
            {reviewRevision && diff.details.length > 0 && (
              <ul className="mt-1 grid max-h-24 gap-0.5 overflow-y-auto text-xs text-muted-foreground sm:grid-cols-2">
                {diff.details.slice(0, 8).map((detail, index) => <li key={`${index}-${detail}`} className="truncate">{detail}</li>)}
                {diff.details.length > 8 && <li className="text-muted-foreground/70">+ {diff.details.length - 8} more changes</li>}
              </ul>
            )}
            {pendingRevision && (
              <p className="mt-1 text-xs text-muted-foreground">
                Reason: {pendingRevision.reason} · Submitted {pendingRevision.submitted_at ? new Date(pendingRevision.submitted_at).toLocaleString() : ""}
                {pendingRevision.submitted_by ? ` by ${pendingRevision.submitted_by}` : ""}
              </p>
            )}
            {activeRevision && (
              <p className="mt-1 text-xs text-muted-foreground">
                Approved {activeRevision.decided_at ? new Date(activeRevision.decided_at).toLocaleString() : ""}
                {activeRevision.decided_by ? ` by ${activeRevision.decided_by}` : ""}
              </p>
            )}
            {activeRevision?.decision_comment && (
              <p className="mt-1 text-xs text-muted-foreground">Approval comment: {activeRevision.decision_comment}</p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!governance && !pendingRevision && !draftRevision && (
            <>
              <input
                aria-label="Initial WBS submission reason"
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                placeholder="Reason for baseline approval"
                className="h-8 min-w-48 rounded-md border border-input bg-background px-2 text-xs"
              />
              <Button
                size="sm"
                disabled={busy || !reason.trim()}
                onClick={() => runAction(() => actions.submitInitial(reason.trim()))}
              >
                <Send className="mr-1.5 h-3.5 w-3.5" /> Submit baseline
              </Button>
            </>
          )}
          {governance && !draftRevision && !pendingRevision && (
            <>
              <input
                aria-label="WBS amendment reason"
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                placeholder="Reason for amendment"
                className="h-8 min-w-48 rounded-md border border-input bg-background px-2 text-xs"
              />
              <Button
                size="sm"
                disabled={busy || !reason.trim()}
                onClick={() => runAction(() => actions.createAmendment(reason.trim()), onDraftReady)}
              >
                <GitCompareArrows className="mr-1.5 h-3.5 w-3.5" /> Start amendment
              </Button>
            </>
          )}
          {draftRevision && (
            <Button
              size="sm"
              disabled={busy}
              onClick={() => runAction(() => actions.submitDraft(draftRevision.id))}
            >
              <Send className="mr-1.5 h-3.5 w-3.5" /> Submit amendment
            </Button>
          )}
          {pendingRevision && (
            <>
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => runAction(() => actions.withdraw(pendingRevision.id), onDraftReady)}
              >
                Withdraw
              </Button>
              {isApprover && (
                <>
                  <input
                    aria-label="Approval or rejection comment"
                    value={comment}
                    onChange={(event) => setComment(event.target.value)}
                    placeholder="Comment (required to reject)"
                    className="h-8 min-w-48 rounded-md border border-input bg-background px-2 text-xs"
                  />
                  <Button
                    size="sm"
                    disabled={busy}
                    onClick={() => runAction(() => actions.decide(pendingRevision.id, "approve", comment.trim() || undefined), onDraftReady)}
                  >
                    <Check className="mr-1.5 h-3.5 w-3.5" /> Approve
                  </Button>
                  <Button
                    size="sm"
                    variant="destructive"
                    disabled={busy || !comment.trim()}
                    onClick={() => runAction(() => actions.decide(pendingRevision.id, "reject", comment.trim()), onDraftReady)}
                  >
                    <X className="mr-1.5 h-3.5 w-3.5" /> Reject
                  </Button>
                </>
              )}
            </>
          )}
        </div>
      </div>
      {isAdmin && (
        <details className="mt-3 border-t border-border pt-2">
          <summary className="cursor-pointer text-xs font-medium text-muted-foreground">Full-access WBS approvers</summary>
          <p className="mt-1 text-xs text-muted-foreground">
            Only active system administrators can be assigned. The submitter cannot approve their own revision.
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <select
              aria-label="Select system administrator"
              value={selectedAdminId}
              onChange={(event) => setSelectedAdminId(event.target.value)}
              className="h-8 min-w-52 rounded-md border border-input bg-background px-2 text-xs"
            >
              <option value="">Select an administrator</option>
              {admins.map((admin) => (
                <option key={admin.id} value={admin.id}>
                  {admin.full_name || admin.id}
                </option>
              ))}
            </select>
            <Button
              size="sm"
              variant="outline"
              disabled={busy || !selectedAdminId || approverIds.includes(selectedAdminId)}
              onClick={() => runAction(() => actions.setApprover(selectedAdminId, true))}
            >
              <UserPlus className="mr-1.5 h-3.5 w-3.5" /> Assign
            </Button>
          </div>
          <ul className="mt-2 grid gap-1 sm:grid-cols-2 lg:grid-cols-3">
            {approverIds.map((id) => {
              const admin = admins.find((person) => person.id === id);
              return (
                <li key={id} className="flex items-center justify-between gap-2 rounded-md border px-2 py-1 text-xs">
                  <span className="truncate">{admin?.full_name || id}</span>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-6 px-1.5 text-muted-foreground"
                    disabled={busy}
                    onClick={() => runAction(() => actions.setApprover(id, false))}
                    aria-label={`Remove ${admin?.full_name || id} as WBS approver`}
                  >
                    <UserMinus className="h-3.5 w-3.5" />
                  </Button>
                </li>
              );
            })}
            {approverIds.length === 0 && <li className="text-xs text-muted-foreground">No WBS approvers assigned.</li>}
          </ul>
        </details>
      )}
      {revisions.length > 0 && (
        <details className="mt-3 border-t border-border pt-2">
          <summary className="cursor-pointer text-xs font-medium text-muted-foreground">Revision history ({revisions.length})</summary>
          <ol className="mt-2 grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
            {revisions.map((revision) => (
              <li key={revision.id} className={cn(
                "rounded-md border px-2 py-1.5 text-xs",
                revision.id === governance?.active_revision_id && "border-status-ontrack-line bg-status-ontrack-bg/50",
              )}>
                <div className="flex justify-between gap-2">
                  <span className="font-medium">Revision {revision.revision_number} · {revision.revision_type}</span>
                  <span className="capitalize text-muted-foreground">{revision.status}</span>
                </div>
                <p className="mt-0.5 truncate text-muted-foreground">{revision.reason}</p>
                {revision.decision_comment && <p className="mt-0.5 text-muted-foreground">{revision.decision_comment}</p>}
              </li>
            ))}
          </ol>
        </details>
      )}
    </section>
  );
}
