"use client";

import { useEffect, useState } from "react";
import { listMobileSyncQueue, listMobileSyncSessions } from "@/lib/mobile/mobile-queries";
import { Loader2, Clock, CheckCircle, AlertTriangle, XCircle } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export default function SyncStatusPage() {
  const [sessions, setSessions] = useState<any[]>([]);
  const [queue, setQueue] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      listMobileSyncSessions(),
      listMobileSyncQueue(),
    ]).then(([s, q]) => {
      if (s.data) setSessions(s.data);
      if (q.data) setQueue(q.data);
      setLoading(false);
    });
  }, []);

  if (loading) return <div className="flex items-center justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground" /></div>;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Sync status</h1>
        <p className="text-sm text-muted-foreground">Recent sync sessions and pending queue items</p>
      </div>

      <div>
        <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider mb-3">Recent sync sessions</h2>
        {sessions.length === 0 ? (
          <div className="rounded-lg border border-border px-6 py-8 text-center text-sm text-muted-foreground">No sync sessions</div>
        ) : (
          <div className="space-y-1">
            {sessions.map((s) => (
              <div key={s.id} className="flex items-center gap-3 rounded-lg border border-border px-3 py-2 text-sm">
                {s.status === "completed" ? <CheckCircle className="h-4 w-4 text-status-ontrack-fg" /> :
                 s.status === "failed" ? <XCircle className="h-4 w-4 text-status-blocked-fg" /> :
                 s.status === "conflict" ? <AlertTriangle className="h-4 w-4 text-status-atrisk-fg" /> :
                 <Clock className="h-4 w-4 text-text-link" />}
                <span>{s.status}</span>
                <span className="text-xs text-muted-foreground">{s.records_uploaded || 0} up / {s.records_downloaded || 0} down</span>
                <span className="text-xs text-muted-foreground ml-auto">{new Date(s.started_at).toLocaleString()}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      <div>
        <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider mb-3">Sync queue</h2>
        {queue.length === 0 ? (
          <div className="rounded-lg border border-border px-6 py-8 text-center text-sm text-muted-foreground">Queue is empty</div>
        ) : (
          <div className="space-y-1">
            {queue.map((q) => (
              <div key={q.id} className="flex items-center gap-3 rounded-lg border border-border px-3 py-2 text-sm">
                <div className={cn(
                  "h-2 w-2 rounded-full",
                  q.status === "synced" ? "bg-status-ontrack-dot" :
                  q.status === "failed" ? "bg-status-blocked-dot" : "bg-status-atrisk-dot"
                )} />
                <span className="font-mono text-xs">{q.operation}</span>
                <span className="text-xs">{q.table_name}</span>
                <span className="text-xs text-muted-foreground ml-auto">{new Date(q.created_at).toLocaleString()}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
