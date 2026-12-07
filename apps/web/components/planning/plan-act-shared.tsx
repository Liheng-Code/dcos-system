"use client";

import { cn } from "@/lib/utils";
import { STATUS_TRANSITIONS, type LibraryStatus } from "@/lib/planning/activity-library/types";

const STATUS_STYLE: Record<LibraryStatus, string> = {
  draft: "bg-status-draft-bg text-status-draft-fg",
  under_review: "bg-status-live-bg text-status-live-fg",
  approved: "bg-status-complete-bg text-status-complete-fg",
  active: "bg-status-ontrack-bg text-status-ontrack-fg",
  superseded: "bg-status-draft-bg text-status-draft-fg line-through",
  archived: "bg-status-draft-bg text-status-draft-fg",
};

export const STATUS_LABEL: Record<LibraryStatus, string> = {
  draft: "Draft",
  under_review: "Under review",
  approved: "Approved",
  active: "Active",
  superseded: "Superseded",
  archived: "Archived",
};

export function ActStatusPill({ status }: { status: LibraryStatus }) {
  return (
    <span className={cn("inline-flex rounded px-2 py-0.5 text-[11px] font-medium font-mono uppercase tracking-[0.09em]", STATUS_STYLE[status])}>
      {STATUS_LABEL[status]}
    </span>
  );
}

export function CodeChip({ code }: { code: string }) {
  return <span className="font-mono text-xs font-medium text-primary">{code}</span>;
}

/** Next lifecycle moves offered for a status (the database trigger is the authority). */
export function nextStatuses(status: LibraryStatus): LibraryStatus[] {
  return STATUS_TRANSITIONS[status];
}

export function EmptyNote({ children }: { children: React.ReactNode }) {
  return <div className="rounded-md border border-dashed border-border p-6 text-center text-sm text-muted-foreground">{children}</div>;
}
