import * as React from "react"

import { cn } from "@/lib/utils"

// DCOS Design System StatusPill: the one status vocabulary. Square marker plus
// a word. Never invent a seventh state; reword the specifics through `label`
// ("Slipping 3d", "Not in baseline") and keep the state.

export type DsStatus = "ontrack" | "atrisk" | "blocked" | "complete" | "draft" | "live"

const STATES: Record<DsStatus, { label: string; pill: string; dot: string }> = {
  ontrack: { label: "On track", pill: "bg-status-ontrack-bg text-status-ontrack-fg", dot: "bg-status-ontrack-dot" },
  atrisk: { label: "At risk", pill: "bg-status-atrisk-bg text-status-atrisk-fg", dot: "bg-status-atrisk-dot" },
  blocked: { label: "Blocked", pill: "bg-status-blocked-bg text-status-blocked-fg", dot: "bg-status-blocked-dot" },
  complete: { label: "Complete", pill: "bg-status-complete-bg text-status-complete-fg", dot: "bg-status-complete-dot" },
  draft: { label: "Draft", pill: "bg-status-draft-bg text-status-draft-fg", dot: "bg-status-draft-dot" },
  live: { label: "Live", pill: "bg-status-live-bg text-status-live-fg", dot: "bg-status-live-dot" },
}

export function StatusPill({
  status = "draft",
  label,
  size = "md",
  className,
  ...props
}: Omit<React.ComponentProps<"span">, "children"> & {
  status?: DsStatus
  label?: React.ReactNode
  size?: "sm" | "md"
}) {
  const s = STATES[status] ?? STATES.draft
  const sm = size === "sm"
  return (
    <span
      data-slot="status-pill"
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-sm font-medium leading-[1.2] align-middle",
        sm ? "h-[18px] px-1.5 text-xs" : "h-[22px] px-2 text-[13px]",
        s.pill,
        className,
      )}
      {...props}
    >
      <span aria-hidden="true" className={cn("rounded-[1px]", sm ? "size-1.5" : "size-[7px]", s.dot)} />
      {label ?? s.label}
    </span>
  )
}
