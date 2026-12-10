"use client";

import { useEffect, useState, useCallback } from "react";
import { createClient } from "@/lib/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { CheckSquare } from "lucide-react";
import { format } from "date-fns";
import LeaveRequestDetail from "@/components/hr/leave/leave-request-detail";
import { sendLeaveDecision, type LeaveDecisionAction } from "@/lib/hr/leave-decision-client";
import { listLeaveRequestsByFilterWithStatusSubmittedPendingCancellationOrderedByStartDate } from "@/lib/hr/hr-queries";

interface LeaveRequest {
  id: string;
  leave_type_id: string;
  employee_id: string;
  start_date: string;
  end_date: string;
  days_requested: number;
  status: string;
  reason: string;
  approver_1_id: string;
  approver_2_id: string;
  approver_1_status: string;
  approver_2_status: string;
  profiles: { full_name: string; employee_id: string };
  leave_types: { leave_name: string };
}

const STATUS_COLORS: Record<string, string> = {
  submitted:            "bg-status-live-bg text-status-live-fg",
  pending_cancellation: "bg-status-atrisk-bg text-status-atrisk-fg",
};

export default function ApprovalsPage() {
  const [requests, setRequests] = useState<LeaveRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentUserId, setCurrentUserId] = useState("");
  const [detailId, setDetailId] = useState<string | null>(null);
  const [rejectFormReqId, setRejectFormReqId] = useState<string | null>(null);
  const [rejectNotes, setRejectNotes] = useState("");
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    const supabase = createClient();
    const { data: userData } = await supabase.auth.getUser();
    const uid = userData.user?.id || "";
    setCurrentUserId(uid);

    const { data } = await listLeaveRequestsByFilterWithStatusSubmittedPendingCancellationOrderedByStartDate(`approver_1_id.eq."${uid}",approver_2_id.eq."${uid}"`);

    const raw = (data || []) as unknown as LeaveRequest[];

    // Cancellation requests: any involved approver can act
    // Sequential chain for new requests: user sees only the step they need to act on
    const filtered = raw.filter((req) => {
      if (req.status === "pending_cancellation") return true;
      if (req.approver_1_id === uid) return req.approver_1_status === "pending";
      if (req.approver_2_id === uid) return req.approver_1_status === "approved" && req.approver_2_status === "pending";
      return false;
    });

    setRequests(filtered);
    setLoading(false);
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  // ── Inline actions ────────────────────────────────────────

  const decide = async (req: LeaveRequest, action: LeaveDecisionAction, notes?: string) => {
    setActionLoading(req.id);
    setActionError(null);
    try {
      await sendLeaveDecision(req.id, action, notes);
      setRejectFormReqId(null);
      setRejectNotes("");
      await fetchData();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to record the decision.");
    } finally {
      setActionLoading(null);
    }
  };

  // The same two buttons decide a new request or a request to cancel approved leave.
  const handleInlineApprove = (req: LeaveRequest) =>
    decide(req, req.status === "pending_cancellation" ? "approve_cancellation" : "approve");

  const handleInlineReject = async (req: LeaveRequest) => {
    if (!rejectNotes.trim()) { setActionError("Please provide a reason for rejection."); return; }
    await decide(req, req.status === "pending_cancellation" ? "deny_cancellation" : "reject", rejectNotes);
  };

  if (detailId) {
    return (
      <div className="max-w-2xl mt-4">
        <LeaveRequestDetail
          requestId={detailId}
          onClose={() => setDetailId(null)}
          onStatusChange={() => { setDetailId(null); fetchData(); }}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="leave-page-header">
        <div className="-ml-56">
          <h2 className="text-2xl font-bold tracking-tight">Approvals</h2>
          <p className="text-muted-foreground">Leave requests awaiting your decision</p>
        </div>
      </div>

      <Card>
        <CardContent className="pt-4">
          {loading ? (
            <div className="py-8 text-center text-muted-foreground">Loading...</div>
          ) : requests.length === 0 ? (
            <div className="py-10 text-center">
              <CheckSquare className="h-12 w-12 text-muted-foreground/50 mx-auto mb-2" />
              <p className="text-muted-foreground">No pending approvals</p>
            </div>
          ) : (
            <div className="space-y-2">
              {actionError && (
                <div className="rounded-md bg-status-blocked-bg border border-status-blocked-line px-4 py-3 text-sm text-status-blocked-fg mb-3">
                  {actionError}
                </div>
              )}
              {requests.map((req) => (
                <div
                  key={req.id}
                  className="rounded-lg border border-border p-4 hover:bg-muted/30 transition-colors"
                >
                  <div className="flex items-start justify-between">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="font-medium">{req.profiles.full_name}</p>
                        <span className="text-xs text-muted-foreground">{req.profiles.employee_id}</span>
                        <Badge variant="outline" className="text-xs">{req.leave_types.leave_name}</Badge>
                        <Badge className={`text-xs ${STATUS_COLORS[req.status] || "bg-surface-sunken text-text-body"}`}>
                          {req.status.replace(/_/g, " ").toUpperCase()}
                        </Badge>
                      </div>
                      <p className="text-sm text-muted-foreground mt-1 whitespace-pre-wrap">{req.reason}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {format(new Date(req.start_date), "dd MMM")} — {format(new Date(req.end_date), "dd MMM yyyy")} · {req.days_requested} day{req.days_requested !== 1 ? "s" : ""}
                      </p>
                    </div>
                    <Button size="sm" variant="outline" className="ml-4 flex-shrink-0" onClick={() => setDetailId(req.id)}>
                      View details
                    </Button>
                  </div>

                  {/* Inline reject form */}
                  {rejectFormReqId === req.id ? (
                    <div className="mt-3 space-y-2 p-3 rounded-lg border border-status-blocked-line bg-status-blocked-bg">
                      <p className="text-sm font-medium text-status-blocked-fg">Reason for rejection</p>
                      <textarea
                        className="w-full rounded border border-status-blocked-line bg-surface-card px-3 py-2 text-sm resize-none"
                        rows={3}
                        value={rejectNotes}
                        onChange={(e) => { setRejectNotes(e.target.value); setActionError(null); }}
                        placeholder="Required — explain why the request is rejected"
                        autoFocus
                      />
                      <div className="flex gap-2">
                        <Button variant="destructive"
                          size="sm"
                          onClick={() => handleInlineReject(req)}
                          disabled={actionLoading === req.id}
                          
                        >
                          {actionLoading === req.id ? "Rejecting..." : "Confirm Rejection"}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => { setRejectFormReqId(null); setRejectNotes(""); }}
                          disabled={actionLoading === req.id}
                        >
                          Cancel
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-3 flex gap-2">
                      <Button
                        size="sm"
                        onClick={(e) => { e.stopPropagation(); handleInlineApprove(req); }}
                        disabled={actionLoading === req.id}
                        
                      >
                        {actionLoading === req.id ? "Processing..." : "Approve"}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={(e) => { e.stopPropagation(); setRejectFormReqId(req.id); setRejectNotes(""); setActionError(null); }}
                        disabled={actionLoading === req.id}
                        className="text-status-blocked-fg border-status-blocked-line hover:bg-status-blocked-bg"
                      >
                        Reject
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
