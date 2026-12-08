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
import { type ApprovalSummaryRow } from "@/lib/reporting/insights-service";

interface Props {
  approvals: ApprovalSummaryRow[];
  loading: boolean;
}

export function ApprovalPipelineTable({ approvals, loading }: Props) {
  if (loading) {
    return <div className="h-32 animate-pulse rounded-xl bg-surface-sunken" />;
  }

  if (approvals.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-line-hairline py-8 text-center text-sm text-muted-foreground">
        No approval data for this project.
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-line-hairline shadow-ds-1">
      <Table>
        <TableHeader>
          <TableRow className="bg-surface-page text-xs">
            <TableHead className="w-36 font-semibold text-text-body">Module</TableHead>
            <TableHead className="text-center font-semibold text-trade-finishes">Pending review</TableHead>
            <TableHead className="text-center font-semibold text-tone-info-fg">Pending approval</TableHead>
            <TableHead className="text-center font-semibold text-status-ontrack-fg">Approved / closed</TableHead>
            <TableHead className="text-center font-semibold text-status-blocked-fg">Rejected / cancelled</TableHead>
            <TableHead className="text-center font-semibold text-text-body">Total in pipeline</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {approvals.map((row) => {
            const total =
              Number(row.pending_review) +
              Number(row.pending_approval) +
              Number(row.approved) +
              Number(row.rejected);

            return (
              <TableRow key={row.discipline} className="text-xs hover:bg-surface-hover/60">
                <TableCell className="font-semibold text-text-strong">{row.discipline}</TableCell>
                <TableCell className="text-center">
                  <Cell value={Number(row.pending_review)} className="text-trade-finishes bg-trade-finishes/10" />
                </TableCell>
                <TableCell className="text-center">
                  <Cell value={Number(row.pending_approval)} className="text-tone-info-fg bg-surface-info-soft" />
                </TableCell>
                <TableCell className="text-center">
                  <Cell value={Number(row.approved)} className="text-status-ontrack-fg bg-status-ontrack-bg" />
                </TableCell>
                <TableCell className="text-center">
                  <Cell value={Number(row.rejected)} className="text-status-blocked-fg bg-status-blocked-bg" />
                </TableCell>
                <TableCell className="text-center font-medium">{total}</TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

function Cell({ value, className }: { value: number; className: string }) {
  if (value === 0) return <span className="text-text-faint">—</span>;
  return (
    <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold", className)}>
      {value}
    </span>
  );
}
