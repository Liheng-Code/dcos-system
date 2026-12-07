// "My work" on the landing page: what is waiting for the signed-in user, per module.
//
// Two kinds of item:
//  - Personal: records that name the user (task owner / reviewer / approver,
//    leave approver, overtime approver).
//  - Role queues: records waiting for a decision that the user's roles may make
//    (role_permissions.approve). These are not assigned to one person, so they
//    are labelled "for your role".
// Every count is a head request, all run in parallel in one round.

import { createClient } from "@/lib/supabase/client";
import {
  countClaimsAwaitingCertification,
  countDocumentsAwaitingReview,
  countMyOverdueTasks,
  countMyTasksDueBetween,
  countOvertimeApprovalsByApproverIdWithStatusPending,
  countPosAwaitingApproval,
  countPrsAwaitingApproval,
  countTasksAwaitingMyDecision,
  listApprovePermissionsForRoles,
  listLeaveRequestsByFilterWithStatusSubmittedPendingCancellation,
} from "@/lib/dashboard/dashboard-queries";

/** One of the six DCOS status states; drives the count colour. */
export type MyWorkTone = "blocked" | "atrisk" | "live";

export interface MyWorkItem {
  /** Module manifest key the item belongs to. */
  moduleKey: string;
  label: string;
  count: number;
  tone: MyWorkTone;
  href: string;
  /** True when the queue is for the user's role rather than named to them. */
  roleQueue?: boolean;
}

const DAY_MS = 86_400_000;
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);
const isoDay = (d: Date) => d.toISOString().slice(0, 10);

type CountResult = PromiseLike<{ count: number | null; error: unknown }>;

async function safeCount(query: CountResult): Promise<number> {
  try {
    const { count, error } = await query;
    return error ? 0 : (count ?? 0);
  } catch {
    return 0;
  }
}

export async function loadMyWork(): Promise<MyWorkItem[]> {
  const supabase = createClient();
  const { data: auth } = await supabase.auth.getUser();
  const uid = auth.user?.id;
  if (!uid) return [];

  const now = new Date();
  const today = isoDay(now);
  const inSeven = isoDay(new Date(now.getTime() + 7 * DAY_MS));

  // Round 1: personal counts and the user's approve rights, together.
  const rolesPromise = supabase.rpc("my_role_codes").then(async ({ data, error }) => {
    const codes = error ? [] : ((data ?? []) as string[]);
    if (codes.length === 0) return new Set<string>();
    const { data: perms } = await listApprovePermissionsForRoles(codes);
    return new Set((perms ?? []).map((p: { module: string; action: string }) => `${p.module}:${p.action}`));
  });

  const leavePromise = listLeaveRequestsByFilterWithStatusSubmittedPendingCancellation(
    `approver_1_id.eq."${uid}",approver_2_id.eq."${uid}"`,
  ).then(({ data }) =>
    // Same rule as the sidebar badge: approver 2 acts only after approver 1 approved.
    (data ?? []).filter(
      (r: { status: string; approver_1_id: string; approver_1_status: string; approver_2_id: string; approver_2_status: string }) => {
        if (r.status === "pending_cancellation") return true;
        if (r.approver_1_id === uid) return r.approver_1_status === "pending";
        if (r.approver_2_id === uid) return r.approver_1_status === "approved" && r.approver_2_status === "pending";
        return false;
      },
    ).length,
  );

  const [overdue, dueSoon, toDecide, leave, overtime, rights] = await Promise.all([
    safeCount(countMyOverdueTasks(uid, today)),
    safeCount(countMyTasksDueBetween(uid, today, inSeven)),
    safeCount(countTasksAwaitingMyDecision(uid)),
    Promise.resolve(leavePromise).catch(() => 0),
    safeCount(countOvertimeApprovalsByApproverIdWithStatusPending(uid)),
    Promise.resolve(rolesPromise).catch(() => new Set<string>()),
  ]);

  // Role queues: only for rights the user actually holds.
  const has = (key: string) => rights.has(key);
  const [prs, pos, docs, claims] = await Promise.all([
    has("procurement:pr") ? safeCount(countPrsAwaitingApproval()) : Promise.resolve(0),
    [...rights].some((r) => r.startsWith("procurement:po")) ? safeCount(countPosAwaitingApproval()) : Promise.resolve(0),
    has("document_control:approve_document") ? safeCount(countDocumentsAwaitingReview()) : Promise.resolve(0),
    has("qs:claims") ? safeCount(countClaimsAwaitingCertification()) : Promise.resolve(0),
  ]);

  const items: MyWorkItem[] = [
    { moduleKey: "project", label: plural(overdue, "overdue task", "overdue tasks"), count: overdue, tone: "blocked", href: "/dashboard/my-tasks" },
    { moduleKey: "project", label: plural(dueSoon, "task due in 7 days", "tasks due in 7 days"), count: dueSoon, tone: "atrisk", href: "/dashboard/my-tasks" },
    { moduleKey: "project", label: plural(toDecide, "task to review or approve", "tasks to review or approve"), count: toDecide, tone: "live", href: "/dashboard/my-tasks" },
    { moduleKey: "hr", label: plural(leave, "leave request to approve", "leave requests to approve"), count: leave, tone: "live", href: "/dashboard/hr/leave/approvals" },
    { moduleKey: "hr", label: plural(overtime, "overtime request to approve", "overtime requests to approve"), count: overtime, tone: "live", href: "/dashboard/hr/overtime/approvals" },
    { moduleKey: "procurement", label: plural(prs, "PR awaiting approval", "PRs awaiting approval"), count: prs, tone: "live", href: "/dashboard/procurement/pr", roleQueue: true },
    { moduleKey: "procurement", label: plural(pos, "PO awaiting approval", "POs awaiting approval"), count: pos, tone: "live", href: "/dashboard/procurement/po", roleQueue: true },
    { moduleKey: "document_control", label: plural(docs, "document awaiting review", "documents awaiting review"), count: docs, tone: "live", href: "/dashboard/documents", roleQueue: true },
    { moduleKey: "qs", label: plural(claims, "claim awaiting certification", "claims awaiting certification"), count: claims, tone: "live", href: "/dashboard/qs/claims", roleQueue: true },
  ];
  return items.filter((i) => i.count > 0);
}
