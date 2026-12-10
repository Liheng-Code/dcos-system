"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { format } from "date-fns";
import { sendLeaveDecision, type LeaveDecisionAction } from "@/lib/hr/leave-decision-client";
import { getLeaveRequestById, getProfileById, insertLeaveNotification, insertLeaveRequestComment, listLeaveRequestCommentsByLeaveRequestId } from "@/lib/hr/hr-queries";

interface LeaveRequest {
  id: string;
  employee_id: string;
  leave_type_id: string;
  start_date: string;
  end_date: string;
  days_requested: number;
  is_half_day: boolean;
  half_day_period: string;
  reason: string;
  status: string;
  submission_date: string;
  approver_1_id: string;
  approver_1_status: string;
  approver_1_date: string;
  approver_1_notes: string;
  approver_2_id: string;
  approver_2_status: string;
  approver_2_date: string;
  approver_2_notes: string;
  cancellation_reason: string;
  profiles: { full_name: string; employee_id: string; email: string };
  leave_types: { leave_name: string; is_paid: boolean };
}

interface Comment {
  id: string;
  comment_text: string;
  is_internal: boolean;
  created_at: string;
  profiles: { full_name: string };
}

interface Props {
  requestId: string;
  onClose: () => void;
  onStatusChange: () => void;
}

const STATUS_COLORS: Record<string, string> = {
  draft:                "bg-status-draft-bg text-status-draft-fg",
  submitted:            "bg-status-live-bg text-status-live-fg",
  approved:             "bg-status-complete-bg text-status-complete-fg",
  rejected:             "bg-status-blocked-bg text-status-blocked-fg",
  cancelled:            "bg-status-draft-bg text-status-draft-fg",
  withdrawn:            "bg-status-draft-bg text-status-draft-fg",
  pending_cancellation: "bg-status-atrisk-bg text-status-atrisk-fg",
};

export default function LeaveRequestDetail({ requestId, onClose, onStatusChange }: Props) {
  const [request, setRequest] = useState<LeaveRequest | null>(null);
  const [comments, setComments] = useState<Comment[]>([]);
  const [currentUserId, setCurrentUserId] = useState<string>("");
  const [loading, setLoading] = useState(true);

  const [showRejectForm, setShowRejectForm] = useState(false);
  const [showCancelForm, setShowCancelForm] = useState(false);
  const [rejectNotes, setRejectNotes] = useState("");
  const [cancelReason, setCancelReason] = useState("");
  const [newComment, setNewComment] = useState("");
  const [isInternal, setIsInternal] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getUser().then(({ data }) => {
      if (data.user) setCurrentUserId(data.user.id);
    });

    Promise.all([
      getLeaveRequestById(requestId),
      listLeaveRequestCommentsByLeaveRequestId(requestId),
    ]).then(([reqRes, commRes]) => {
      if (reqRes.data) setRequest(reqRes.data);
      if (commRes.data) setComments(commRes.data);
      setLoading(false);
    });
  }, [requestId]);

  // ── Helpers ───────────────────────────────────────────────
  const isApprover1 = request?.approver_1_id === currentUserId;
  const isApprover2 = request?.approver_2_id === currentUserId;
  const isEmployee = request?.employee_id === currentUserId;
  const canApproveReject =
    (isApprover1 && request?.approver_1_status === "pending") ||
    (isApprover2 && request?.approver_1_status === "approved" && request?.approver_2_status === "pending");

  const queueNotification = async (eventType: string, recipientId: string, subject: string, body: string) => {
    const supabase = createClient();
    const { data: rec } = await getProfileById(recipientId, "full_name, email");
    await insertLeaveNotification({
      leave_request_id: requestId,
      event_type: eventType,
      recipient_id: recipientId,
      recipient_email: rec?.email,
      recipient_name: rec?.full_name,
      subject,
      body,
    });
  };

  // ── Decisions (recorded and posted by the server) ──
  const decide = async (action: LeaveDecisionAction, notes?: string) => {
    if (!request) return;
    setActionLoading(true);
    setActionError(null);
    try {
      await sendLeaveDecision(requestId, action, notes);
      onStatusChange();
      onClose();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to record the decision.");
    } finally {
      setActionLoading(false);
    }
  };

  const handleApprove = () => decide("approve");

  const handleReject = async () => {
    if (!rejectNotes.trim()) { setActionError("Please provide a reason for rejection."); return; }
    await decide("reject", rejectNotes);
  };

  // ── Withdraw (employee withdraws a submitted request) ─────
  const handleWithdraw = async () => {
    if (!request) return;
    setActionLoading(true);
    setActionError(null);

    try {
      const res = await fetch("/api/hr/leave/withdraw", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestId }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to withdraw request.");

      onStatusChange();
      onClose();
    } catch (err: any) {
      setActionError(err.message || "Failed to withdraw request.");
    } finally {
      setActionLoading(false);
    }
  };

  // ── Request Cancellation (employee cancels an approved leave) ──
  const handleRequestCancellation = async () => {
    if (!cancelReason.trim()) { setActionError("Please provide a reason for cancellation."); return; }
    if (!request) return;
    setActionLoading(true);
    setActionError(null);

    try {
      const res = await fetch("/api/hr/leave/cancel-request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestId, reason: cancelReason }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to request cancellation.");

      onStatusChange();
      onClose();
    } catch (err: any) {
      setActionError(err.message || "Failed to request cancellation.");
    } finally {
      setActionLoading(false);
    }
  };

  // ── Approve/Reject cancellation (approver action on pending_cancellation) ──
  const handleCancellationDecision = (approve: boolean) => decide(approve ? "approve_cancellation" : "deny_cancellation");

  // ── Add Comment ───────────────────────────────────────────
  const handleAddComment = async () => {
    if (!newComment.trim()) return;
    const supabase = createClient();
    await insertLeaveRequestComment({
      leave_request_id: requestId,
      commented_by: currentUserId,
      comment_text: newComment,
      is_internal: isInternal,
    });
    setNewComment("");
    // Refresh comments
    const { data } = await listLeaveRequestCommentsByLeaveRequestId(requestId);
    setComments(data || []);
  };

  if (loading || !request) {
    return <div className="p-6 text-center text-muted-foreground">Loading...</div>;
  }

  return (
    <div className="p-6 space-y-5 max-w-2xl">
      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <h2 className="text-xl font-bold">{request.profiles.full_name}</h2>
          <p className="text-sm text-muted-foreground">{request.profiles.employee_id}</p>
        </div>
        <Badge className={`text-xs px-3 py-1 ${STATUS_COLORS[request.status] || "bg-surface-sunken text-text-body"}`}>
          {request.status.replace(/_/g, " ").toUpperCase()}
        </Badge>
      </div>

      {/* Details */}
      <Card>
        <CardContent className="pt-4 space-y-3 text-sm">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <p className="text-muted-foreground">Leave type</p>
              <p className="font-medium">{request.leave_types.leave_name}
                <span className="text-muted-foreground ml-1 text-xs">({request.leave_types.is_paid ? "Paid" : "Unpaid"})</span>
              </p>
            </div>
            <div>
              <p className="text-muted-foreground">Days requested</p>
              <p className="font-medium">
                {request.days_requested} day{request.days_requested !== 1 ? "s" : ""}
                {request.is_half_day && <span className="text-muted-foreground ml-1 text-xs">({request.half_day_period})</span>}
              </p>
            </div>
            <div>
              <p className="text-muted-foreground">Start date</p>
              <p className="font-medium">{format(new Date(request.start_date), "dd MMM yyyy")}</p>
            </div>
            <div>
              <p className="text-muted-foreground">End date</p>
              <p className="font-medium">{format(new Date(request.end_date), "dd MMM yyyy")}</p>
            </div>
          </div>
          <div>
            <p className="text-muted-foreground">Reason</p>
            <p className="mt-1">{request.reason}</p>
          </div>
          {request.cancellation_reason && (
            <div className="p-3 rounded bg-status-atrisk-bg border border-status-atrisk-line">
              <p className="text-xs font-medium text-status-atrisk-fg">Cancellation reason</p>
              <p className="text-sm mt-0.5 text-status-atrisk-fg">{request.cancellation_reason}</p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Approval trail */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">Approval trail</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <div className="flex items-center justify-between py-1 border-b border-border">
            <span className="text-muted-foreground">Approver 1</span>
            <div className="flex items-center gap-2">
              <span>{request.approver_1_id ? "(assigned)" : "—"}</span>
              {request.approver_1_status && (
                <Badge className={`text-xs ${request.approver_1_status === "approved" ? "bg-status-ontrack-bg text-status-ontrack-fg" : request.approver_1_status === "rejected" ? "bg-status-blocked-bg text-status-blocked-fg" : "bg-status-atrisk-bg text-status-atrisk-fg"}`}>
                  {request.approver_1_status}
                </Badge>
              )}
              {request.approver_1_date && (
                <span className="text-xs text-muted-foreground">{format(new Date(request.approver_1_date), "dd MMM")}</span>
              )}
            </div>
          </div>
          {request.approver_1_notes && (
            <p className="text-xs text-muted-foreground pl-2">Note: {request.approver_1_notes}</p>
          )}
          {request.approver_2_id && (
            <div className="flex items-center justify-between py-1">
              <span className="text-muted-foreground">Approver 2</span>
              <div className="flex items-center gap-2">
                {request.approver_2_status && (
                  <Badge className={`text-xs ${request.approver_2_status === "approved" ? "bg-status-ontrack-bg text-status-ontrack-fg" : "bg-status-atrisk-bg text-status-atrisk-fg"}`}>
                    {request.approver_2_status}
                  </Badge>
                )}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Action error */}
      {actionError && (
        <div className="rounded-md bg-status-blocked-bg border border-status-blocked-line px-4 py-3 text-sm text-status-blocked-fg">
          {actionError}
        </div>
      )}

      {/* Approver actions */}
      {canApproveReject && !showRejectForm && (
        <div className="flex gap-3">
          <Button onClick={handleApprove} disabled={actionLoading} className="flex-1">
            {actionLoading ? "Processing..." : "Approve"}
          </Button>
          <Button variant="outline" onClick={() => setShowRejectForm(true)} disabled={actionLoading} className="flex-1 text-status-blocked-fg border-status-blocked-line hover:bg-status-blocked-bg">
            Reject
          </Button>
        </div>
      )}

      {canApproveReject && showRejectForm && (
        <div className="space-y-3 p-4 rounded-lg border border-status-blocked-line bg-status-blocked-bg">
          <p className="text-sm font-medium text-status-blocked-fg">Reason for rejection</p>
          <textarea
            className="w-full rounded border border-status-blocked-line bg-surface-card px-3 py-2 text-sm resize-none"
            rows={3}
            value={rejectNotes}
            onChange={(e) => setRejectNotes(e.target.value)}
            placeholder="Required — explain why the request is rejected"
          />
          <div className="flex gap-2">
            <Button variant="destructive" onClick={handleReject} disabled={actionLoading} className="text-sm">
              Confirm rejection
            </Button>
            <Button variant="outline" size="sm" onClick={() => { setShowRejectForm(false); setRejectNotes(""); }}>
              Back
            </Button>
          </div>
        </div>
      )}

      {/* Cancellation approval (approver sees this when status = pending_cancellation) */}
      {request.status === "pending_cancellation" && (isApprover1 || isApprover2) && (
        <div className="p-4 rounded-lg border border-status-atrisk-line bg-status-atrisk-bg space-y-2">
          <p className="text-sm font-medium text-status-atrisk-fg">Employee requests cancellation of this approved leave</p>
          <div className="flex gap-2">
            <Button onClick={() => handleCancellationDecision(true)} disabled={actionLoading} className="text-sm">
              Approve cancellation
            </Button>
            <Button variant="outline" size="sm" onClick={() => handleCancellationDecision(false)} disabled={actionLoading}>
              Deny cancellation
            </Button>
          </div>
        </div>
      )}

      {/* Employee actions */}
      {isEmployee && request.status === "submitted" && (
        <Button variant="outline" onClick={handleWithdraw} disabled={actionLoading} className="w-full text-trade-finishes border-trade-finishes/30 hover:bg-trade-finishes/10">
          Withdraw request
        </Button>
      )}

      {isEmployee && request.status === "approved" && !showCancelForm && (
        <Button variant="outline" onClick={() => setShowCancelForm(true)} disabled={actionLoading} className="w-full">
          Request cancellation
        </Button>
      )}

      {isEmployee && showCancelForm && (
        <div className="space-y-3 p-4 rounded-lg border border-border">
          <p className="text-sm font-medium">Reason for cancellation</p>
          <textarea
            className="w-full rounded border border-input bg-background px-3 py-2 text-sm resize-none"
            rows={2}
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            placeholder="Why do you need to cancel this leave?"
          />
          <div className="flex gap-2">
            <Button onClick={handleRequestCancellation} disabled={actionLoading} size="sm">
              Submit cancellation request
            </Button>
            <Button variant="outline" size="sm" onClick={() => { setShowCancelForm(false); setCancelReason(""); }}>
              Back
            </Button>
          </div>
        </div>
      )}

      {/* Comments */}
      <div className="space-y-3">
        <h3 className="text-sm font-semibold">Comments</h3>
        {comments.length === 0 ? (
          <p className="text-xs text-muted-foreground">No comments yet.</p>
        ) : (
          <div className="space-y-2">
            {comments.map((c) => (
              <div key={c.id} className={`text-sm px-3 py-2 rounded-lg border ${c.is_internal ? "bg-status-atrisk-bg border-status-atrisk-line" : "bg-muted/40 border-border"}`}>
                <div className="flex justify-between text-xs text-muted-foreground mb-1">
                  <span className="font-medium">{c.profiles.full_name}</span>
                  <span>{format(new Date(c.created_at), "dd MMM HH:mm")}</span>
                </div>
                <p>{c.comment_text}</p>
                {c.is_internal && <span className="text-xs text-status-atrisk-fg">Internal note</span>}
              </div>
            ))}
          </div>
        )}
        <div className="space-y-2">
          <textarea
            className="w-full rounded border border-input bg-background px-3 py-2 text-sm resize-none"
            rows={2}
            value={newComment}
            onChange={(e) => setNewComment(e.target.value)}
            placeholder="Add a comment..."
          />
          <div className="flex items-center justify-between">
            <label className="flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer">
              <input type="checkbox" checked={isInternal} onChange={(e) => setIsInternal(e.target.checked)} className="h-3 w-3" />
              Internal note (HR only)
            </label>
            <Button size="sm" variant="outline" onClick={handleAddComment} disabled={!newComment.trim()}>
              Add comment
            </Button>
          </div>
        </div>
      </div>

      <Button variant="ghost" className="w-full text-muted-foreground" onClick={onClose}>
        Close
      </Button>
    </div>
  );
}
