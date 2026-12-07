"use client";

import { useEffect, useState } from "react";
import { Bot, ChevronLeft, ChevronRight, Cpu, Loader2, RotateCcw, User, X } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import {
  AUDIT_ACTION_LABELS,
  AUDIT_ACTIONS,
  AUDITED_TABLES,
  auditFieldChanges,
  auditTableLabel,
  formatAuditValue,
  humanizeField,
  type AuditAction,
  type AuditActorType,
  type AuditEvent,
  type AuditEventsPage,
} from "@/lib/audit/audit-events";

// WP1 central audit log viewer: every create, change and delete on the organisation, people, permission and
// project tables, newest first. Read-only; the data is append-only in the database.

const PAGE_SIZE = 50;

const ACTION_STYLE: Record<AuditAction, string> = {
  insert: "bg-tone-neutral-bg text-tone-neutral-fg",
  update: "bg-tone-neutral-bg text-tone-neutral-fg",
  delete: "bg-tone-neutral-bg text-tone-neutral-fg",
  submit: "bg-status-live-bg text-status-live-fg",
  approve: "bg-status-complete-bg text-status-complete-fg",
  reject: "bg-status-blocked-bg text-status-blocked-fg",
  assign: "bg-tone-neutral-bg text-tone-neutral-fg",
  export: "bg-surface-sunken text-text-body",
};

const ACTOR_ICON: Record<AuditActorType, typeof User> = { user: User, system: Cpu, ai: Bot };

const selectClass = "rounded-lg border border-border bg-background py-2 px-3 text-sm outline-hidden focus:border-primary";

function actorLabel(e: AuditEvent): string {
  if (e.actor_type === "system") return "System";
  const name = e.actor_name ?? "Unknown user";
  if (e.actor_type === "ai") return e.on_behalf_of_name ? `AI for ${e.on_behalf_of_name}` : "AI";
  return name;
}

function changeSummary(e: AuditEvent): string {
  if (e.action === "update") {
    const fields = auditFieldChanges(e).map((c) => humanizeField(c.field));
    if (fields.length === 0) return "";
    return fields.length > 4 ? `${fields.slice(0, 4).join(", ")} +${fields.length - 4} more` : fields.join(", ");
  }
  const row = e.new_values ?? e.old_values ?? {};
  const label = ["name", "full_name", "department_name", "project_name", "code", "project_code", "role_code", "department_code"]
    .map((k) => row[k])
    .find((v) => typeof v === "string" && v.length > 0);
  return typeof label === "string" ? label : "";
}

export function AuditEventsPanel() {
  const [page, setPage] = useState<AuditEventsPage>({ events: [], total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<AuditEvent | null>(null);

  const [table, setTable] = useState("");
  const [action, setAction] = useState("");
  const [actorType, setActorType] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  async function load(nextOffset: number) {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(nextOffset) });
      if (table) params.set("table_name", table);
      if (action) params.set("action", action);
      if (actorType) params.set("actor_type", actorType);
      if (dateFrom) params.set("date_from", new Date(`${dateFrom}T00:00:00`).toISOString());
      if (dateTo) params.set("date_to", new Date(`${dateTo}T23:59:59.999`).toISOString());
      const res = await fetch(`/api/admin/audit-events?${params.toString()}`);
      const json = await res.json();
      if (!res.ok) throw new Error(typeof json?.error === "string" ? json.error : "Could not load the audit log.");
      setPage(json as AuditEventsPage);
      setOffset(nextOffset);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load the audit log.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    // Reload from the first page whenever a filter changes (fetch-on-filter-change, as in the other admin lists).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [table, action, actorType, dateFrom, dateTo]);

  const hasFilters = !!(table || action || actorType || dateFrom || dateTo);
  const from = page.total === 0 ? 0 : offset + 1;
  const to = Math.min(offset + PAGE_SIZE, page.total);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <select value={table} onChange={(e) => setTable(e.target.value)} className={selectClass} aria-label="Record type">
          <option value="">All record types</option>
          {Object.entries(AUDITED_TABLES).map(([key, label]) => (
            <option key={key} value={key}>{label}</option>
          ))}
        </select>
        <select value={action} onChange={(e) => setAction(e.target.value)} className={selectClass} aria-label="Action">
          <option value="">All actions</option>
          {AUDIT_ACTIONS.map((a) => (
            <option key={a} value={a}>{AUDIT_ACTION_LABELS[a]}</option>
          ))}
        </select>
        <select value={actorType} onChange={(e) => setActorType(e.target.value)} className={selectClass} aria-label="Made by">
          <option value="">People, system and AI</option>
          <option value="user">People</option>
          <option value="system">System</option>
          <option value="ai">AI</option>
        </select>
        <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className={selectClass} aria-label="From date" />
        <span className="text-xs text-muted-foreground">to</span>
        <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className={selectClass} aria-label="To date" />
        {hasFilters && (
          <button
            type="button"
            onClick={() => {
              setTable("");
              setAction("");
              setActorType("");
              setDateFrom("");
              setDateTo("");
            }}
            className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
          >
            <X className="h-3 w-3" />
            Clear
          </button>
        )}
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      ) : error ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-border py-20 text-center">
          <p className="text-sm text-destructive">{error}</p>
          <button
            type="button"
            onClick={() => load(offset)}
            className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-xs font-medium hover:bg-muted"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Retry
          </button>
        </div>
      ) : (
        <>
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-sm">
              <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">When</th>
                  <th className="px-3 py-2 font-medium">Action</th>
                  <th className="px-3 py-2 font-medium">Record type</th>
                  <th className="px-3 py-2 font-medium">Record</th>
                  <th className="px-3 py-2 font-medium">Changes</th>
                  <th className="px-3 py-2 font-medium">By</th>
                  <th className="px-3 py-2 font-medium">Project</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {page.events.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-6 py-16 text-center text-muted-foreground">No audit events found.</td>
                  </tr>
                ) : (
                  page.events.map((e) => {
                    const ActorIcon = ACTOR_ICON[e.actor_type] ?? User;
                    return (
                      <tr key={e.id} onClick={() => setSelected(e)} className="cursor-pointer hover:bg-muted/30">
                        <td className="whitespace-nowrap px-3 py-2 text-xs text-muted-foreground">{new Date(e.occurred_at).toLocaleString()}</td>
                        <td className="px-3 py-2">
                          <span className={cn("rounded px-1.5 py-0.5 text-xs font-medium", ACTION_STYLE[e.action])}>
                            {AUDIT_ACTION_LABELS[e.action] ?? e.action}
                          </span>
                        </td>
                        <td className="px-3 py-2">{auditTableLabel(e.table_name)}</td>
                        <td className="max-w-[180px] truncate px-3 py-2 font-mono text-xs" title={e.record_id ?? ""}>{e.record_id ?? "—"}</td>
                        <td className="max-w-[280px] truncate px-3 py-2 text-xs text-muted-foreground">{changeSummary(e)}</td>
                        <td className="whitespace-nowrap px-3 py-2">
                          <span className="inline-flex items-center gap-1.5">
                            <ActorIcon className="h-3.5 w-3.5 text-muted-foreground" />
                            {actorLabel(e)}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-xs">{e.project_code ?? ""}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>{page.total === 0 ? "No events" : `Showing ${from}–${to} of ${page.total}`}</span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={offset === 0}
                onClick={() => load(Math.max(0, offset - PAGE_SIZE))}
                className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" /> Newer
              </button>
              <button
                type="button"
                disabled={offset + PAGE_SIZE >= page.total}
                onClick={() => load(offset + PAGE_SIZE)}
                className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 disabled:opacity-40"
              >
                Older <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </>
      )}

      <AuditEventDialog event={selected} onClose={() => setSelected(null)} />
    </div>
  );
}

function AuditEventDialog({ event, onClose }: { event: AuditEvent | null; onClose: () => void }) {
  const changes = event ? auditFieldChanges(event) : [];
  return (
    <Dialog open={event !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-2xl">
        {event && (
          <>
            <DialogHeader>
              <DialogTitle>
                {AUDIT_ACTION_LABELS[event.action] ?? event.action}: {auditTableLabel(event.table_name)}
              </DialogTitle>
              <DialogDescription>
                {new Date(event.occurred_at).toLocaleString()} by {actorLabel(event)}
                {event.project_code ? ` · ${event.project_code}` : ""}
              </DialogDescription>
            </DialogHeader>
            <dl className="grid grid-cols-[120px_1fr] gap-x-3 gap-y-1 text-xs">
              <dt className="text-muted-foreground">Record</dt>
              <dd className="font-mono break-all">{event.record_id ?? "—"}</dd>
              {event.reason && (
                <>
                  <dt className="text-muted-foreground">Reason</dt>
                  <dd>{event.reason}</dd>
                </>
              )}
              {event.request_id && (
                <>
                  <dt className="text-muted-foreground">Request</dt>
                  <dd className="font-mono break-all">{event.request_id}</dd>
                </>
              )}
            </dl>
            <div className="max-h-[50vh] overflow-auto rounded-lg border border-border">
              <table className="w-full text-xs">
                <thead className="bg-muted/40 text-left text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 font-medium">Field</th>
                    <th className="px-3 py-2 font-medium">Before</th>
                    <th className="px-3 py-2 font-medium">After</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {changes.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="px-3 py-6 text-center text-muted-foreground">No field details.</td>
                    </tr>
                  ) : (
                    changes.map((c) => (
                      <tr key={c.field}>
                        <td className="px-3 py-1.5 font-medium">{humanizeField(c.field)}</td>
                        <td className="px-3 py-1.5 break-all text-muted-foreground">{formatAuditValue(c.before)}</td>
                        <td className="px-3 py-1.5 break-all">{formatAuditValue(c.after)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <p className="text-[11px] text-muted-foreground">
              Audit records cannot be changed or deleted. Personal fields show as [redacted].
            </p>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
