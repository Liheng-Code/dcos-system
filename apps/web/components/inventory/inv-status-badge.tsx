"use client"

import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"
import { INV_STATUS_LABELS } from "./inv-types"

const STATUS_CLASSES: Record<string, string> = {
  draft: "bg-status-draft-bg text-status-draft-fg border-status-draft-line",
  submitted: "bg-status-live-bg text-status-live-fg border-status-live-line",
  approved: "bg-status-complete-bg text-status-complete-fg border-status-complete-line",
  confirmed: "bg-status-complete-bg text-status-complete-fg border-status-complete-line",
  issued: "bg-status-complete-bg text-status-complete-fg border-status-complete-line",
  partially_issued: "bg-status-atrisk-bg text-status-atrisk-fg border-status-atrisk-line",
  under_inspection: "bg-status-live-bg text-status-live-fg border-status-live-line",
  rejected: "bg-status-blocked-bg text-status-blocked-fg border-status-blocked-line",
  cancelled: "bg-status-draft-bg text-status-draft-fg border-status-draft-line",
  in_transit: "bg-status-live-bg text-status-live-fg border-status-live-line",
  received: "bg-status-complete-bg text-status-complete-fg border-status-complete-line",
  discrepancy: "bg-status-blocked-bg text-status-blocked-fg border-status-blocked-line",
  open: "bg-status-ontrack-bg text-status-ontrack-fg border-status-ontrack-line",
  counting: "bg-tone-neutral-bg text-tone-neutral-fg border-line-hairline",
  pending_approval: "bg-status-complete-bg text-status-complete-fg border-status-complete-line",
  completed: "bg-status-complete-bg text-status-complete-fg border-status-complete-line",
  pending: "bg-status-live-bg text-status-live-fg border-status-live-line",
  resolved: "bg-status-complete-bg text-status-complete-fg border-status-complete-line",
  // Returns
  inspected: "bg-status-complete-bg text-status-complete-fg border-status-complete-line",
  posted: "bg-status-complete-bg text-status-complete-fg border-status-complete-line",
  // Tools
  available: "bg-status-ontrack-bg text-status-ontrack-fg border-status-ontrack-line",
  maintenance: "bg-status-atrisk-bg text-status-atrisk-fg border-status-atrisk-line",
  disposed: "bg-surface-sunken text-text-body border-line-hairline",
  // Tool issues
  overdue: "bg-status-blocked-bg text-status-blocked-fg border-status-blocked-line",
  returned: "bg-status-atrisk-bg text-status-atrisk-fg border-status-atrisk-line",
  damaged: "bg-status-blocked-bg text-status-blocked-fg border-status-blocked-line",
  lost: "bg-status-blocked-bg text-status-blocked-fg border-status-blocked-line",
}

export function InvStatusBadge({ status }: { status: string }) {
  return (
    <Badge
      variant="outline"
      className={cn("text-xs font-medium", STATUS_CLASSES[status] ?? "bg-surface-sunken text-text-body border-line-hairline")}
    >
      {INV_STATUS_LABELS[status] ?? status}
    </Badge>
  )
}
