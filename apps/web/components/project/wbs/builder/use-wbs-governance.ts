"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  createWbsAmendment,
  decideWbsRevision,
  loadWbsGovernance,
  setWbsRevisionApprover,
  submitInitialWbs,
  submitWbsRevision,
  withdrawWbsRevision,
  type WbsProjectGovernance,
  type WbsRevision,
} from "@/lib/project/wbs/wbs-governance-service";

export function useWbsGovernance(projectId: string) {
  const [governance, setGovernance] = useState<WbsProjectGovernance | null>(null);
  const [revisions, setRevisions] = useState<WbsRevision[]>([]);
  const [isApprover, setIsApprover] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [admins, setAdmins] = useState<{ id: string; full_name: string | null }[]>([]);
  const [approverIds, setApproverIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [hasError, setHasError] = useState(false);

  const refresh = useCallback(async () => {
    if (!projectId) {
      setGovernance(null);
      setRevisions([]);
      setIsApprover(false);
      setIsAdmin(false);
      setAdmins([]);
      setApproverIds([]);
      setHasError(false);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const state = await loadWbsGovernance(projectId);
      setGovernance(state.governance);
      setRevisions(state.revisions);
      setIsApprover(state.isApprover);
      setIsAdmin(state.isAdmin);
      setAdmins(state.admins);
      setApproverIds(state.approverIds);
      setHasError(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to load WBS governance");
      setGovernance(null);
      setRevisions([]);
      setIsApprover(false);
      setIsAdmin(false);
      setAdmins([]);
      setApproverIds([]);
      setHasError(true);
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    // The effect starts an async fetch; refresh updates state after that fetch completes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh();
  }, [refresh]);

  const draftRevision = useMemo(
    () => revisions.find((revision) => revision.status === "draft") ?? null,
    [revisions],
  );
  const pendingRevision = useMemo(
    () => revisions.find((revision) => revision.status === "submitted") ?? null,
    [revisions],
  );
  const structureReadOnly = loading || hasError || !!pendingRevision || (!!governance && !draftRevision);

  const run = useCallback(async (action: () => Promise<unknown>) => {
    try {
      await action();
      await refresh();
      return true;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "WBS governance action failed");
      return false;
    }
  }, [refresh]);

  const actions = useMemo(() => ({
    submitInitial: (reason: string) => run(() => submitInitialWbs(projectId, reason)),
    createAmendment: (reason: string) => run(() => createWbsAmendment(projectId, reason)),
    submitDraft: (revisionId: string) => run(() => submitWbsRevision(revisionId)),
    withdraw: (revisionId: string) => run(() => withdrawWbsRevision(revisionId)),
    decide: (revisionId: string, decision: "approve" | "reject", comment?: string) =>
      run(() => decideWbsRevision(revisionId, decision, comment)),
    setApprover: (userId: string, active: boolean) =>
      run(() => setWbsRevisionApprover(userId, active)),
  }), [projectId, run]);

  return {
    governance,
    revisions,
    draftRevision,
    pendingRevision,
    isApprover,
    isAdmin,
    admins,
    approverIds,
    loading,
    hasError,
    structureReadOnly,
    refresh,
    actions,
  };
}
