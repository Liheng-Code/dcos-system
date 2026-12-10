// Sends an approver's decision to the server, which checks it and posts balances and attendance.
export type LeaveDecisionAction = "approve" | "reject" | "approve_cancellation" | "deny_cancellation";

export async function sendLeaveDecision(requestId: string, action: LeaveDecisionAction, notes?: string): Promise<void> {
  const response = await fetch("/api/hr/leave/decide", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ requestId, action, notes }),
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error || "Failed to record the decision.");
  }
}
