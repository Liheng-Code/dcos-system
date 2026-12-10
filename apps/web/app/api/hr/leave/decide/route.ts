import { NextRequest, NextResponse } from "next/server";
import { decideLeaveCancellation, decideLeaveRequest } from "@/lib/hr/leave";
import { createAdminClient, createUserClient } from "@/lib/supabase/server";

const ACTIONS = ["approve", "reject", "approve_cancellation", "deny_cancellation"] as const;
type Action = (typeof ACTIONS)[number];

const MESSAGES = {
  not_found: { error: "Leave request not found", status: 404 },
  not_pending: { error: "This request is no longer waiting for a decision", status: 409 },
  not_your_turn: { error: "You are not the approver for this step", status: 403 },
  reason_required: { error: "Please provide a reason for rejection.", status: 400 },
} as const;

// An approver's decision. The server checks whose turn it is; users cannot update leave_requests directly.
export async function POST(request: NextRequest) {
  const userClient = await createUserClient();
  const { data: { user } } = await userClient.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json().catch(() => ({}));
  const action = body.action as Action;
  if (typeof body.requestId !== "string" || !ACTIONS.includes(action)) {
    return NextResponse.json({ error: "requestId and a valid action are required" }, { status: 400 });
  }

  const admin = createAdminClient();
  const outcome =
    action === "approve" || action === "reject"
      ? await decideLeaveRequest(admin, {
          requestId: body.requestId,
          approverId: user.id,
          decision: action === "approve" ? "approved" : "rejected",
          notes: typeof body.notes === "string" ? body.notes : undefined,
        })
      : await decideLeaveCancellation(admin, { requestId: body.requestId, actorId: user.id, approve: action === "approve_cancellation" });

  if (!outcome.ok) {
    const message = MESSAGES[outcome.error as keyof typeof MESSAGES] ?? { error: "Could not record the decision", status: 400 };
    return NextResponse.json({ error: message.error }, { status: message.status });
  }
  return NextResponse.json({ success: true });
}
