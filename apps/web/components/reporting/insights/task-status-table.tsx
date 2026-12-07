"use client";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { type DisciplineSummary } from "@/lib/reporting/insights-service";

interface Props {
  disciplines: DisciplineSummary[];
  loading: boolean;
  onDrillDown?: (discipline: string) => void;
}

const STATUS_COLUMNS = [
  { key: "open",        label: "Open",       className: "text-text-body bg-surface-page" },
  { key: "in_progress", label: "In Progress", className: "text-tone-info-fg bg-surface-info-soft" },
  { key: "paused",      label: "Paused",      className: "text-text-muted bg-surface-page" },
  { key: "blocked",     label: "Blocked",     className: "text-status-atrisk-fg bg-status-atrisk-bg" },
  { key: "review",      label: "Review",      className: "text-trade-finishes bg-trade-finishes/10" },
  { key: "submitted",   label: "Submitted",   className: "text-tone-info-fg bg-surface-info-soft" },
  { key: "completed",   label: "Completed",   className: "text-status-ontrack-fg bg-status-ontrack-bg" },
  { key: "closed",      label: "Closed",      className: "text-status-ontrack-fg bg-status-ontrack-bg" },
  { key: "cancelled",   label: "Cancelled",   className: "text-text-faint bg-surface-page" },
  { key: "rejected",    label: "Rejected",    className: "text-status-blocked-fg bg-status-blocked-bg" },
] as const;

function StatusBadge({ count, className }: { count: number; className: string }) {
  if (count === 0) return <span className="text-text-faint">—</span>;
  return (
    <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold", className)}>
      {count}
    </span>
  );
}

export function TaskStatusTable({ disciplines, loading, onDrillDown }: Props) {
  if (loading) {
    return (
      <div className="h-40 animate-pulse rounded-xl bg-surface-sunken" />
    );
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-line-hairline shadow-ds-1">
      <Table>
        <TableHeader>
          <TableRow className="bg-surface-page text-xs">
            <TableHead className="w-36 font-semibold text-text-body">Module</TableHead>
            {STATUS_COLUMNS.map((col) => (
              <TableHead key={col.key} className="text-center font-semibold text-text-body">
                {col.label}
              </TableHead>
            ))}
            <TableHead className="text-center font-semibold text-text-body">Total</TableHead>
            <TableHead className="text-center font-semibold text-text-body">% done</TableHead>
            <TableHead className="text-center font-semibold text-text-body">Overdue</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {disciplines.map((d) => {
            const doneCount =
              (d.statusCounts["completed"] ?? 0) + (d.statusCounts["closed"] ?? 0);
            const donePct =
              d.totalTasks > 0 ? Math.round((doneCount / d.totalTasks) * 100) : 0;

            return (
              <TableRow key={d.discipline} className={cn("text-xs hover:bg-surface-hover/60", d.discipline && onDrillDown && "cursor-pointer")}>
                <TableCell
                  className="font-semibold text-text-strong"
                  onClick={() => onDrillDown?.(d.discipline)}
                >{d.discipline}</TableCell>
                {STATUS_COLUMNS.map((col) => (
                  <TableCell key={col.key} className="text-center">
                    <StatusBadge
                      count={d.statusCounts[col.key] ?? 0}
                      className={col.className}
                    />
                  </TableCell>
                ))}
                <TableCell className="text-center font-medium">{d.totalTasks}</TableCell>
                <TableCell className="text-center">
                  <span className={cn(
                    "font-semibold",
                    donePct >= 80 ? "text-status-ontrack-fg" : donePct >= 50 ? "text-text-link" : "text-text-body",
                  )}>
                    {donePct}%
                  </span>
                </TableCell>
                <TableCell className="text-center">
                  {d.overdueCount > 0 ? (
                    <span className="font-semibold text-status-blocked-fg">{d.overdueCount}</span>
                  ) : (
                    <span className="text-text-faint">—</span>
                  )}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
