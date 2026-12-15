"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, CheckCircle2, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { useProject } from "@/components/dashboard/project-context";
import { useCanOpenRoute } from "@/components/project/projects/overview/use-can-open-route";
import { groupAttention, isoDay, type AttentionBucket, type AttentionItem } from "@/lib/project/projects/attention";
import { loadAttentionItems } from "@/lib/project/projects/overview-queries";

const BUCKET_TEXT: Record<AttentionBucket, string> = {
  overdue: "text-status-blocked-fg",
  soon: "text-status-atrisk-fg",
  later: "text-muted-foreground",
};

function formatDay(due: string) {
  const [y, m, d] = due.slice(0, 10).split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

/** Whole days waited, counted as project_overview_summary() does (floor of the elapsed time). */
function waitedDays(started: string, now: number) {
  return Math.max(0, Math.floor((now - new Date(started).getTime()) / 86_400_000));
}

// Open, dated items across the project's modules (all disciplines, doc 02-01-00-02 block E): overdue first,
// then due within 7 days. Approvals, open incidents and observations fall due waitDays after they started.
export function AttentionPanel({ projectId, projectCode, waitDays = 7 }: { projectId: string; projectCode?: string; waitDays?: number }) {
  const { setSelectedProjectId } = useProject();
  const canOpen = useCanOpenRoute();
  const [items, setItems] = useState<AttentionItem[] | null>(null);

  useEffect(() => {
    loadAttentionItems(projectId).then(setItems).catch(() => setItems([]));
  }, [projectId]);

  // Only modules this user can open; while settings load, nothing is hidden (as the route guard does).
  const [now] = useState(() => Date.now());
  const today = isoDay(new Date(now));
  // On the project's own page its code in front of a register number says nothing: "PRJ-…-PC-DCOS-PR-001" → "DCOS-PR-001"
  const shortRef = (ref: string) => (projectCode && ref.startsWith(`${projectCode}-`) ? ref.slice(projectCode.length + 1) : ref);
  const groups = items ? groupAttention(items, today, waitDays).filter((g) => canOpen(g.source.href)) : [];

  const overdue = groups.reduce((s, g) => s + g.overdue, 0);
  const soon = groups.reduce((s, g) => s + g.soon, 0);
  const selectProject = () => setSelectedProjectId(projectId);

  return (
    <section className="@container rounded-xl border border-border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b px-5 py-3">
        <h3 className="text-sm font-semibold">Needs attention</h3>
        {items && groups.length > 0 && (
          <div className="flex items-center gap-3 text-xs">
            <span className={cn("font-medium", overdue ? BUCKET_TEXT.overdue : "text-muted-foreground")}>{overdue} overdue</span>
            <span className={cn("font-medium", soon ? BUCKET_TEXT.soon : "text-muted-foreground")}>{soon} due in 7 days</span>
          </div>
        )}
      </div>

      {!items ? (
        <div className="space-y-3 p-5">
          {[1, 2, 3].map((i) => <div key={i} className="h-5 animate-pulse rounded bg-muted" />)}
        </div>
      ) : groups.length === 0 ? (
        <div className="flex items-center gap-2 px-5 py-8 text-sm text-muted-foreground">
          <CheckCircle2 className="h-4 w-4 text-status-ontrack-fg" />
          Nothing open with a due date.
        </div>
      ) : (
        <div className="divide-y">
          {groups.map((g) => (
            <div key={g.source.key} className="px-5 py-3">
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 [&>span]:whitespace-nowrap">
                  <p className="text-sm font-medium">{g.source.label}</p>
                  {g.overdue > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-sm bg-status-blocked-bg px-1.5 py-0.5 text-[10px] font-medium text-status-blocked-fg">
                      <AlertCircle className="h-3 w-3" /> {g.overdue} overdue
                    </span>
                  )}
                  {g.soon > 0 && (
                    <span className="rounded-sm bg-status-atrisk-bg px-1.5 py-0.5 text-[10px] font-medium text-status-atrisk-fg">
                      {g.soon} this week
                    </span>
                  )}
                  {g.later > 0 && <span className="text-[10px] text-muted-foreground">{g.later} later</span>}
                </div>
                <Link href={g.source.href} onClick={selectProject} className="flex shrink-0 items-center text-xs font-medium text-primary hover:underline">
                  View all {g.total > g.preview.length ? `(${g.total})` : ""} <ChevronRight className="h-3 w-3" />
                </Link>
              </div>
              <ul className="space-y-0.5">
                {g.preview.map((i) => (
                  <li key={i.id}>
                    <Link
                      href={i.href ?? g.source.href}
                      onClick={selectProject}
                      className="flex items-center gap-3 rounded-md px-2 py-1 text-sm hover:bg-muted/60"
                    >
                      {i.ref && <span title={i.ref} className="hidden w-28 shrink-0 truncate font-mono text-xs text-muted-foreground @md:block">{shortRef(i.ref)}</span>}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate">{i.title}</span>
                        {i.ref && <span className="block truncate font-mono text-[11px] text-muted-foreground @md:hidden">{shortRef(i.ref)}</span>}
                      </span>
                      <span className={cn("shrink-0 text-xs tabular-nums", BUCKET_TEXT[i.bucket])}
                        title={i.started ? `Since ${formatDay(i.started)}; ${g.source.dueLabel.toLowerCase()} of ${waitDays} days: ${formatDay(i.due)}` : g.source.dueLabel}>
                        {i.started ? `waiting ${waitedDays(i.started, now)} d` : formatDay(i.due)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
