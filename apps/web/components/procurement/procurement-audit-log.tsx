"use client";

import { useEffect, useState } from "react";
import { listAuditLog } from "@/lib/procurement/procurement-queries";
import { Loader2, History } from "lucide-react";
import { Badge } from "@/components/ui/badge";

interface AuditEntry {
  id: string;
  table_name: string;
  record_id: string;
  action: string;
  old_data: Record<string, unknown> | null;
  new_data: Record<string, unknown> | null;
  changed_by: string | null;
  changed_at: string;
}

const ACTION_COLORS: Record<string, string> = {
  INSERT: "bg-graphite-40 text-tone-neutral-fg border-line-hairline",
  UPDATE: "bg-graphite-40 text-tone-neutral-fg border-line-hairline",
  DELETE: "bg-graphite-40 text-tone-neutral-fg border-line-hairline",
};

export function ProcurementAuditLog() {
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    listAuditLog().then(({ data }) => {
      if (data) setEntries(data as AuditEntry[]);
      setLoading(false);
    });
  }, []);

  if (loading) return <div className="flex items-center justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground" /></div>;

  if (entries.length === 0) return <div className="rounded-xl border border-dashed py-16 text-center text-muted-foreground">No audit log entries yet.</div>;

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <History className="h-4 w-4" />
        <span>Showing last {entries.length} entries</span>
      </div>

      <div className="rounded-lg border">
        <table className="w-full">
          <thead>
            <tr className="border-b bg-muted/50">
              <th className="text-left px-4 py-3 text-xs font-medium text-muted-foreground font-mono uppercase tracking-[0.09em]r">Time</th>
              <th className="text-left px-4 py-3 text-xs font-medium text-muted-foreground font-mono uppercase tracking-[0.09em]r">Action</th>
              <th className="text-left px-4 py-3 text-xs font-medium text-muted-foreground font-mono uppercase tracking-[0.09em]r">Table</th>
              <th className="text-left px-4 py-3 text-xs font-medium text-muted-foreground font-mono uppercase tracking-[0.09em]r">Record ID</th>
              <th className="text-left px-4 py-3 text-xs font-medium text-muted-foreground font-mono uppercase tracking-[0.09em]r">Summary</th>
            </tr>
          </thead>
          <tbody>
            {entries.map(e => {
              const nd = e.new_data;
              const summary = e.action === "INSERT"
                ? "Record created"
                : e.action === "DELETE"
                  ? "Record deleted"
                  : nd
                    ? Object.keys(nd).filter(k => e.old_data && JSON.stringify(e.old_data[k]) !== JSON.stringify(nd[k])).slice(0, 3).join(", ") || "No changes"
                    : "Updated";
              return (
                <tr key={e.id} className="border-b last:border-0 hover:bg-muted/50 text-sm">
                  <td className="px-4 py-3 text-xs text-muted-foreground">{new Date(e.changed_at).toLocaleString()}</td>
                  <td className="px-4 py-3"><Badge className={ACTION_COLORS[e.action] ?? ""} variant="outline">{e.action}</Badge></td>
                  <td className="px-4 py-3 font-mono text-xs">{e.table_name.replace("procurement_", "")}</td>
                  <td className="px-4 py-3 font-mono text-xs text-muted-foreground">{e.record_id.slice(0, 8)}...</td>
                  <td className="px-4 py-3 text-muted-foreground">{summary}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
