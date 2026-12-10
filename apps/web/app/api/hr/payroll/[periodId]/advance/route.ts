import { NextRequest, NextResponse } from "next/server";
import { requirePayrollAdmin } from "@/lib/hr/auth";
import { createUserClient } from "@/lib/supabase/server";
import { dutiesToAct } from "@/lib/hr/payroll-access";
import { notifyPayrollDuties, notifyPayrollEmployees, type PayrollEventType } from "@/components/hr/payroll/payroll-helpers";

interface PayrollPeriodRow {
  id: string;
  status: string;
  label: string | null;
  period_year: number;
  period_month: number;
  rejection_comment: string | null;
}

interface AdvanceRequestBody {
  toStatus?: string;
  action?: string;
  comment?: string;
}

// Forward workflow: current ("from") status -> next ("to") status.
const FORWARD_TRANSITIONS: Record<string, string> = {
  calculated: "hr_reviewed",
  hr_reviewed: "finance_verified",
  finance_verified: "director_approved",
  director_approved: "locked",
  locked: "exported",
  exported: "paid",
};

// "to" status -> the current status a forward transition must be starting from.
const EXPECTED_FROM_STATUS: Record<string, string> = Object.fromEntries(
  Object.entries(FORWARD_TRANSITIONS).map(([from, to]) => [to, from]),
);

// Reject can only happen from these in-review statuses, always back to "calculated".
const REJECTABLE_FROM_STATUSES = ["hr_reviewed", "finance_verified", "director_approved"];

// What the next person in line is told when a run arrives at a status.
const NEXT_STEP_NOTICE: Record<string, { event: PayrollEventType; subject: string; ask: string }> = {
  hr_reviewed: { event: "submitted_to_finance", subject: "Payroll to verify", ask: "is waiting for Finance to verify it" },
  finance_verified: { event: "submitted_to_director", subject: "Payroll to approve", ask: "is waiting for GM / MD approval" },
  director_approved: { event: "director_approved", subject: "Payroll to lock", ask: "is approved and waiting to be locked" },
  locked: { event: "payroll_locked", subject: "Payroll to export", ask: "is locked and waiting for Finance to export it" },
  exported: { event: "payroll_exported", subject: "Payroll to pay", ask: "is exported and waiting to be marked paid" },
};

function periodLabel(period: PayrollPeriodRow): string {
  return period.label || `${period.period_month}/${period.period_year}`;
}

function forwardFieldUpdates(toStatus: string, userId: string, now: string): Record<string, unknown> {
  const updates: Record<string, unknown> = { status: toStatus };
  if (toStatus === "hr_reviewed") { updates.reviewed_by = userId; updates.reviewed_at = now; }
  if (toStatus === "finance_verified") { updates.verified_by = userId; updates.verified_at = now; }
  if (toStatus === "director_approved") { updates.director_approved_by = userId; updates.director_approved_at = now; }
  if (toStatus === "locked") { updates.locked_by = userId; updates.locked_at = now; }
  if (toStatus === "exported") { updates.exported_at = now; }
  return updates;
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ periodId: string }> },
) {
  const auth = await requirePayrollAdmin();
  if (!auth.supabase || !auth.userId) {
    return NextResponse.json({ success: false, message: auth.error ?? "Unauthorized" }, { status: auth.status });
  }
  const { supabase, userId } = auth;

  const { periodId } = await params;

  const body = await request.json().catch(() => null) as AdvanceRequestBody | null;
  if (!body || typeof body.toStatus !== "string" || body.toStatus.trim() === "") {
    return NextResponse.json({ success: false, message: "toStatus is required" }, { status: 400 });
  }
  if (typeof body.action !== "string" || body.action.trim() === "") {
    return NextResponse.json({ success: false, message: "action is required" }, { status: 400 });
  }

  const toStatus = body.toStatus;
  const comment = typeof body.comment === "string" ? body.comment.trim() : "";
  const isReject = toStatus === "calculated";

  if (!isReject && !(toStatus in EXPECTED_FROM_STATUS)) {
    return NextResponse.json({ success: false, message: `Invalid toStatus: ${toStatus}` }, { status: 400 });
  }

  const { data: periodData, error: fetchError } = await supabase
    .from("payroll_periods")
    .select("id, status, label, period_year, period_month, rejection_comment")
    .eq("id", periodId)
    .single();

  if (fetchError || !periodData) {
    return NextResponse.json({ success: false, message: "Payroll period not found" }, { status: 404 });
  }

  const period = periodData as PayrollPeriodRow;
  const fromStatus = period.status;

  if (isReject) {
    if (!REJECTABLE_FROM_STATUSES.includes(fromStatus)) {
      return NextResponse.json(
        { success: false, message: `Cannot reject payroll from status "${fromStatus}"` },
        { status: 400 },
      );
    }
    if (comment === "") {
      return NextResponse.json(
        { success: false, message: "A comment is required to reject payroll" },
        { status: 400 },
      );
    }
  } else {
    const expectedFrom = EXPECTED_FROM_STATUS[toStatus];
    if (fromStatus !== expectedFrom) {
      return NextResponse.json(
        {
          success: false,
          message: `Cannot move payroll from "${fromStatus}" to "${toStatus}" — expected current status "${expectedFrom}"`,
        },
        { status: 400 },
      );
    }
  }

  const now = new Date().toISOString();
  const action = isReject ? "payroll_rejected" : body.action;

  const updates: Record<string, unknown> = isReject
    ? { status: "calculated", rejection_comment: comment }
    : forwardFieldUpdates(toStatus, userId, now);

  // Resubmission after a fix: clear any prior rejection comment when re-entering review.
  if (!isReject && fromStatus === "calculated" && toStatus === "hr_reviewed" && period.rejection_comment) {
    updates.rejection_comment = null;
  }

  // Written as the signed-in user: payroll_period_guard decides whether this person owns the step.
  const userClient = await createUserClient();
  const { data: moved, error: updateError } = await userClient
    .from("payroll_periods")
    .update(updates)
    .eq("id", periodId)
    .select("id");

  if (updateError?.code === "42501" || (!updateError && !moved?.length)) {
    return NextResponse.json(
      { success: false, message: updateError?.message ?? "You cannot move this payroll" },
      { status: 403 },
    );
  }
  if (updateError) {
    return NextResponse.json({ success: false, message: updateError.message }, { status: 500 });
  }

  const { error: auditError } = await supabase.from("payroll_audit_log").insert({
    period_id: periodId,
    user_id: userId,
    action,
    record_type: "period",
    record_id: periodId,
    old_value: { status: fromStatus },
    new_value: { status: toStatus, comment: comment || null },
  });

  if (auditError) {
    return NextResponse.json({ success: false, message: auditError.message }, { status: 500 });
  }

  // Notifications are best-effort — never let a failure here undo the transition above.
  try {
    const label = periodLabel(period);
    if (isReject) {
      await notifyPayrollDuties(
        supabase,
        periodId,
        "payroll_rejected",
        dutiesToAct("calculated"),
        userId,
        `Payroll Rejected — ${label}`,
        `Payroll for ${label} was sent back from "${fromStatus.replace(/_/g, " ")}" to "calculated" for correction. Reason: ${comment}`,
      );
    } else if (toStatus === "paid") {
      const { data: entries } = await supabase
        .from("payroll_entries")
        .select("employee_id")
        .eq("period_id", periodId);
      const employeeIds = [...new Set((entries ?? []).map((e) => e.employee_id as string))];
      await notifyPayrollEmployees(
        supabase,
        periodId,
        "payroll_paid",
        employeeIds,
        `Your Salary Has Been Paid — ${label}`,
        `Your salary for ${label} has been paid.`,
      );
    } else if (NEXT_STEP_NOTICE[toStatus]) {
      const notice = NEXT_STEP_NOTICE[toStatus];
      await notifyPayrollDuties(
        supabase,
        periodId,
        notice.event,
        dutiesToAct(toStatus),
        userId,
        `${notice.subject} — ${label}`,
        `Payroll for ${label} ${notice.ask}.`,
      );
    }
  } catch (notifyError) {
    console.error("payroll advance: notification failed", notifyError);
  }

  return NextResponse.json({ success: true, status: toStatus });
}
