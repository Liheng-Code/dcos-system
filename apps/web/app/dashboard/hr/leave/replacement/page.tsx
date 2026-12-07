"use client";

import { useEffect, useState, useCallback } from "react";
import { createClient } from "@/lib/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { RefreshCw, Plus } from "lucide-react";
import { format } from "date-fns";
import { useRouter } from "next/navigation";
import LeaveRequestDetail from "@/components/hr/leave/leave-request-detail";
import { listLeaveRequestsByEmployeeIdAndLeaveTypeIds, listLeaveTypesWithIsReplacementLeave } from "@/lib/hr/hr-queries";

interface LeaveRequest {
  id: string;
  start_date: string;
  end_date: string;
  days_requested: number;
  status: string;
  reason: string;
  profiles: { full_name: string };
}

const STATUS_COLORS: Record<string, string> = {
  submitted: "bg-status-live-bg text-status-live-fg",
  approved:  "bg-status-complete-bg text-status-complete-fg",
  rejected:  "bg-status-blocked-bg text-status-blocked-fg",
  withdrawn: "bg-status-draft-bg text-status-draft-fg",
};

export default function ReplacementLeavePage() {
  const [requests, setRequests] = useState<LeaveRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [detailId, setDetailId] = useState<string | null>(null);
  const router = useRouter();

  const fetchData = useCallback(async () => {
    const supabase = createClient();
    const { data: userData } = await supabase.auth.getUser();
    const uid = userData.user?.id;
    if (!uid) return;

    // Get replacement leave type IDs
    const { data: replacementTypes } = await listLeaveTypesWithIsReplacementLeave();

    if (!replacementTypes?.length) { setLoading(false); return; }
    const typeIds = replacementTypes.map((t) => t.id);

    const { data } = await listLeaveRequestsByEmployeeIdAndLeaveTypeIds(uid, typeIds);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    setRequests((data || []) as any);
    setLoading(false);
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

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
      <div className="leave-page-header flex items-center justify-between">
        <div className="-ml-56">
          <h2 className="text-2xl font-bold tracking-tight">Replacement leave</h2>
          <p className="text-muted-foreground">Compensation for working on rest days or public holidays</p>
        </div>
        <Button onClick={() => router.push("/dashboard/hr/leave/apply")} className="gap-2">
          <Plus className="h-4 w-4" /> Apply
        </Button>
      </div>

      <Card>
        <CardContent className="pt-4">
          {loading ? (
            <div className="py-8 text-center text-muted-foreground">Loading...</div>
          ) : requests.length === 0 ? (
            <div className="py-10 text-center">
              <RefreshCw className="h-10 w-10 text-muted-foreground/50 mx-auto mb-2" />
              <p className="text-muted-foreground">No replacement leave requests found</p>
            </div>
          ) : (
            <div className="space-y-2">
              {requests.map((req) => (
                <div
                  key={req.id}
                  className="flex items-center justify-between rounded-lg border border-border p-4 hover:bg-muted/30 cursor-pointer"
                  onClick={() => setDetailId(req.id)}
                >
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <Badge className={`text-xs ${STATUS_COLORS[req.status] || "bg-surface-sunken text-text-body"}`}>
                        {req.status.toUpperCase()}
                      </Badge>
                    </div>
                    <p className="text-sm text-muted-foreground">{req.reason}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {format(new Date(req.start_date), "dd MMM")} — {format(new Date(req.end_date), "dd MMM yyyy")} · {req.days_requested} day{req.days_requested !== 1 ? "s" : ""}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
