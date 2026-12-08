import { createClient } from "@/lib/supabase/client";
import type { Json } from "@/lib/supabase/database.types";

type RevisionStatus = "draft" | "submitted" | "approved" | "rejected" | "withdrawn";

export interface WbsRevision {
  id: string;
  project_id: string;
  revision_number: number;
  base_revision_id: string | null;
  revision_type: "initial" | "amendment";
  status: RevisionStatus;
  reason: string;
  proposed_snapshot: Json;
  created_by: string;
  submitted_by: string | null;
  submitted_at: string | null;
  decided_by: string | null;
  decided_at: string | null;
  decision_comment: string | null;
  applied_at: string | null;
  created_at: string;
}

export interface WbsProjectGovernance {
  project_id: string;
  active_revision_id: string;
  active_revision_number: number;
  approved_at: string;
  approved_by: string;
}

export async function loadWbsGovernance(projectId: string): Promise<{
  governance: WbsProjectGovernance | null;
  revisions: WbsRevision[];
  isApprover: boolean;
  isAdmin: boolean;
  admins: { id: string; full_name: string | null }[];
  approverIds: string[];
}> {
  const supabase = createClient();
  const [governanceResult, revisionsResult, userResult] = await Promise.all([
    supabase
      .from("wbs_project_governance")
      .select("project_id, active_revision_id, active_revision_number, approved_at, approved_by")
      .eq("project_id", projectId)
      .maybeSingle(),
    supabase
      .from("wbs_revisions")
      .select("id, project_id, revision_number, base_revision_id, revision_type, status, reason, proposed_snapshot, created_by, submitted_by, submitted_at, decided_by, decided_at, decision_comment, applied_at, created_at")
      .eq("project_id", projectId)
      .order("created_at", { ascending: false }),
    supabase.auth.getUser(),
  ]);
  if (governanceResult.error) throw governanceResult.error;
  if (revisionsResult.error) throw revisionsResult.error;
  if (userResult.error) throw userResult.error;

  const userId = userResult.data.user?.id;
  let isApprover = false;
  let isAdmin = false;
  let admins: { id: string; full_name: string | null }[] = [];
  let approverIds: string[] = [];
  if (userId) {
    const [adminResult, approverResult] = await Promise.all([
      supabase.rpc("is_admin", {}),
      supabase.rpc("is_wbs_revision_approver", { p_user_id: userId }),
    ]);
    if (adminResult.error) throw adminResult.error;
    if (approverResult.error) throw approverResult.error;
    isAdmin = adminResult.data;
    isApprover = approverResult.data;
    if (isAdmin) {
      const [profilesResult, assignmentsResult] = await Promise.all([
        supabase.from("profiles").select("id, full_name, role, status").order("full_name"),
        supabase.from("wbs_revision_approvers").select("user_id, active"),
      ]);
      if (profilesResult.error) throw profilesResult.error;
      if (assignmentsResult.error) throw assignmentsResult.error;
      admins = (profilesResult.data ?? [])
        .filter((profile) => profile.role === "admin" && profile.status === "active")
        .map((profile) => ({ id: profile.id, full_name: profile.full_name }));
      approverIds = (assignmentsResult.data ?? [])
        .filter((assignment) => assignment.active)
        .map((assignment) => assignment.user_id);
    }
  }

  return { governance: governanceResult.data, revisions: revisionsResult.data ?? [], isApprover, isAdmin, admins, approverIds };
}

async function call<T>(request: PromiseLike<{ data: T | null; error: { message: string } | null }>): Promise<T> {
  const result = await request;
  if (result.error) throw new Error(result.error.message);
  if (result.data === null) throw new Error("WBS governance operation returned no result");
  return result.data;
}

export function submitInitialWbs(projectId: string, reason: string): Promise<string> {
  return call(createClient().rpc("wbs_initial_revision_submit", {
    p_project_id: projectId,
    p_reason: reason,
  }));
}

export function createWbsAmendment(projectId: string, reason: string): Promise<string> {
  return call(createClient().rpc("wbs_amendment_create", {
    p_project_id: projectId,
    p_reason: reason,
  }));
}

export async function saveWbsRevisionDraft(revisionId: string, snapshot: Json): Promise<void> {
  const { error } = await createClient().rpc("wbs_revision_save_draft", {
    p_revision_id: revisionId,
    p_snapshot: snapshot,
  });
  if (error) throw new Error(error.message);
}

export async function loadWbsRevisionSnapshot(revisionId: string): Promise<Json> {
  const { data, error } = await createClient()
    .from("wbs_revisions")
    .select("proposed_snapshot")
    .eq("id", revisionId)
    .single();
  if (error) throw error;
  return data.proposed_snapshot;
}

export async function submitWbsRevision(revisionId: string): Promise<void> {
  const { error } = await createClient().rpc("wbs_revision_submit", {
    p_revision_id: revisionId,
  });
  if (error) throw new Error(error.message);
}

export async function withdrawWbsRevision(revisionId: string): Promise<void> {
  const { error } = await createClient().rpc("wbs_revision_withdraw", {
    p_revision_id: revisionId,
  });
  if (error) throw new Error(error.message);
}

export async function decideWbsRevision(
  revisionId: string,
  decision: "approve" | "reject",
  comment?: string,
): Promise<void> {
  const { error } = await createClient().rpc("wbs_revision_decide", {
    p_revision_id: revisionId,
    p_decision: decision,
    p_comment: comment,
  });
  if (error) throw new Error(error.message);
}

export async function setWbsRevisionApprover(userId: string, active: boolean): Promise<void> {
  const supabase = createClient();
  const { data: userResult, error: userError } = await supabase.auth.getUser();
  if (userError) throw userError;
  if (!userResult.user) throw new Error("Sign in to manage WBS approvers");
  const { error } = await supabase
    .from("wbs_revision_approvers")
    .upsert({ user_id: userId, active, assigned_by: userResult.user.id }, { onConflict: "user_id" });
  if (error) throw error;
}
