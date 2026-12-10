// Who approves leave and overtime. The rule itself lives in the database
// (hr_approval_chain): line manager from the organization chart, then HR.
import type { SupabaseClient } from "@supabase/supabase-js";

/** One row of hr_approval_chain() / hr_approval_chains(). */
export interface ChainRow {
  first_approver: string | null;
  final_approver: string | null;
  no_approval: boolean;
  is_manual: boolean;
}

export interface ChainPerson {
  id: string;
  full_name: string | null;
  email: string | null;
}

export interface ChainApproverInfo extends ChainPerson {
  roleLabel: string;
}

export interface ApprovalChainResult {
  firstApprover: ChainApproverInfo | null;
  finalApprover: ChainApproverInfo | null;
  source: "manual" | "auto";
  /** The top of the organization chart: requests are approved as soon as they are made. */
  isExcluded: boolean;
}

export const LINE_MANAGER_LABEL = "Line manager";
export const HR_LABEL = "HR & Administration";
export const MANUAL_LABEL = "Manual assignment";

export function describeChain(row: ChainRow, reportTo: string | null, people: Map<string, ChainPerson>): ApprovalChainResult {
  const approver = (id: string | null, roleLabel: string): ChainApproverInfo | null => {
    if (!id) return null;
    const person = people.get(id);
    return { id, full_name: person?.full_name ?? null, email: person?.email ?? null, roleLabel };
  };
  // A manager who is not active is skipped, so the first approver may sit higher than report_to.
  const firstIsHr = !reportTo && row.final_approver === null;

  return {
    firstApprover: approver(row.first_approver, row.is_manual ? MANUAL_LABEL : firstIsHr ? HR_LABEL : LINE_MANAGER_LABEL),
    finalApprover: approver(row.final_approver, row.is_manual ? MANUAL_LABEL : HR_LABEL),
    source: row.is_manual ? "manual" : "auto",
    isExcluded: row.no_approval,
  };
}

export async function resolveApprovalChain(supabase: SupabaseClient, employeeId: string): Promise<ApprovalChainResult> {
  const [chainRes, profileRes] = await Promise.all([
    supabase.rpc("hr_approval_chain", { p_employee: employeeId }),
    supabase.from("profiles").select("report_to").eq("id", employeeId).single(),
  ]);
  if (chainRes.error) throw new Error(chainRes.error.message);
  const row = ((chainRes.data ?? []) as ChainRow[])[0];
  if (!row) throw new Error("Approval chain not found");

  const ids = [row.first_approver, row.final_approver].filter((id): id is string => !!id);
  const { data: people } = ids.length
    ? await supabase.from("profiles").select("id, full_name, email").in("id", ids)
    : { data: [] };

  return describeChain(
    row,
    (profileRes.data as { report_to: string | null } | null)?.report_to || null,
    new Map(((people ?? []) as ChainPerson[]).map((person) => [person.id, person])),
  );
}

/** One row of hr_my_approvees(): someone whose requests come to the signed-in user. */
export interface Approvee {
  employee_id: string;
  full_name: string | null;
  position_name: string | null;
  department_name: string | null;
  step: "first" | "final";
}

export async function listMyApprovees(supabase: SupabaseClient): Promise<Approvee[]> {
  const { data, error } = await supabase.rpc("hr_my_approvees");
  if (error) throw new Error(error.message);
  return (data ?? []) as Approvee[];
}
