"use client";

import Link from "next/link";
import { FileText } from "lucide-react";
import { ChartCard } from "@/components/dashboard/chart-card";
import { cn } from "@/lib/utils";

interface RecentDocumentItem {
  id: string;
  document_number: string;
  title: string;
  status: string;
  current_revision: number;
  updated_at: string;
}

const STATUS_COLORS: Record<string, string> = {
  draft: "bg-status-draft-bg text-status-draft-fg",
  submitted: "bg-status-live-dot/10 text-status-live-fg",
  under_review: "bg-status-live-dot/10 text-status-live-fg",
  approved: "bg-status-complete-dot/10 text-status-complete-fg",
  approved_with_comment: "bg-status-complete-dot/10 text-status-complete-fg",
  rejected: "bg-status-blocked-dot/10 text-status-blocked-fg",
  ifc: "bg-status-complete-dot/10 text-status-complete-fg",
  superseded: "bg-status-draft-bg text-status-draft-fg",
  archived: "bg-status-draft-bg text-status-draft-fg",
};

export function RecentDocuments({ items }: { items: RecentDocumentItem[] }) {
  return (
    <ChartCard
      title="Recent documents"
      description="Latest updates on this project"
      empty={items.length === 0}
      emptyText="No documents yet"
      className="h-full"
    >
      <div className="-mx-4 divide-y divide-border">
        {items.map((doc) => (
          <Link
            key={doc.id}
            href="/dashboard/documents"
            className="flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-muted/40"
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-trade-finishes/10 text-trade-finishes">
              <FileText className="h-4 w-4" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{doc.document_number}</p>
              <p className="truncate text-xs text-muted-foreground">
                {doc.title} {doc.current_revision > 0 && `· Rev ${doc.current_revision}`}
              </p>
            </div>
            <span
              className={cn(
                "shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium capitalize",
                STATUS_COLORS[doc.status] ?? "bg-graphite-50/10 text-text-muted"
              )}
            >
              {doc.status.replace(/_/g, " ")}
            </span>
          </Link>
        ))}
      </div>
    </ChartCard>
  );
}
