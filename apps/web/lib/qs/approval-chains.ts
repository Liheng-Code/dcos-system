// Approval chains for claims, VOs and tender bids (QS RBAC R10).
// The chain is configured per project in project_approval_flows (defaults in
// qs_default_approval_chain); the database checks every decision against it.
// The app only reads the chain and the caller's can_decide flag: no role lists here.
// Migration: supabase/migrations/20261209170000_qs_rbac_approval_chains.sql

import { createClient } from "@/lib/supabase/client";

export type ApprovalFlowType = "qs_claim_approval" | "qs_vo_approval" | "tender_bid_approval";

export interface ApprovalChainStep {
  /** 1, 2, 3… for claims and VOs; technical / commercial / price / management for tender bids. */
  step: number | string;
  code: string;
  label: string;
  roles: string[];
  /** VO only: the step applies from this amount up. */
  min_amount?: number;
  /** Whether the signed-in user holds one of the step's roles. */
  can_decide: boolean;
}

/** The chain for a project, with can_decide for the signed-in user. Pass an amount to keep only the VO steps that apply to it. */
export async function getApprovalChain(
  projectId: string | null,
  flowType: ApprovalFlowType,
  amount?: number,
): Promise<ApprovalChainStep[]> {
  const { data, error } = await createClient().rpc("qs_approval_steps", {
    // null → the company default chain
    p_project_id: projectId as string,
    p_flow_type: flowType,
    p_amount: amount,
  });
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as ApprovalChainStep[];
}

/** The VO steps that apply to an amount (the same rule the database uses). */
export function stepsForAmount(chain: ApprovalChainStep[], amount: number): ApprovalChainStep[] {
  return chain.filter((s) => (s.min_amount ?? 0) <= amount);
}

/** "PM → QS → Director" */
export function chainSummary(steps: ApprovalChainStep[]): string {
  return steps.map((s) => s.code || s.label).join(" → ");
}

/** The configured chain for one flow, or null when the project uses the default. */
export async function getProjectChainConfig(
  projectId: string,
  flowType: ApprovalFlowType,
): Promise<Omit<ApprovalChainStep, "can_decide">[] | null> {
  const { data, error } = await createClient()
    .from("project_approval_flows")
    .select("role_chain")
    .eq("project_id", projectId)
    .eq("flow_type", flowType)
    .maybeSingle();
  if (error) throw new Error(error.message);
  const chain = data?.role_chain;
  return Array.isArray(chain) && chain.length > 0 ? (chain as unknown as Omit<ApprovalChainStep, "can_decide">[]) : null;
}

/** Saves a project's chain for one flow; null goes back to the default. Needs qs.approval_chains configure. */
export async function saveProjectChainConfig(
  projectId: string,
  flowType: ApprovalFlowType,
  steps: Omit<ApprovalChainStep, "can_decide">[] | null,
): Promise<void> {
  const supabase = createClient();
  if (!steps || steps.length === 0) {
    const { error } = await supabase.from("project_approval_flows").delete().eq("project_id", projectId).eq("flow_type", flowType);
    if (error) throw new Error(error.message);
    return;
  }
  const { error } = await supabase.from("project_approval_flows").upsert(
    { project_id: projectId, flow_type: flowType, role_chain: steps as unknown as never },
    { onConflict: "project_id,flow_type" },
  );
  if (error) throw new Error(error.message);
}
