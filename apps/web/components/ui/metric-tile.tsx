import * as React from "react"

import { cn } from "@/lib/utils"

// DCOS Design System MetricTile: one headline number. Hairline card, 4px
// radius, shadow-1, mono uppercase eyebrow, 30px mono metric, signed mono
// delta, optional 3px status marker on the top edge.

export type MetricTone = "up" | "down" | "neutral"
export type MetricMarker = "ontrack" | "atrisk" | "blocked" | "complete" | "live"

const MARKER: Record<MetricMarker, string> = {
  ontrack: "border-t-status-ontrack-dot",
  atrisk: "border-t-status-atrisk-dot",
  blocked: "border-t-status-blocked-dot",
  complete: "border-t-status-complete-dot",
  live: "border-t-status-live-dot",
}

const TONE: Record<MetricTone, string> = {
  up: "text-status-ontrack-fg",
  down: "text-status-blocked-fg",
  neutral: "text-muted-foreground",
}

/** 1,234,567 (no currency symbol; the unit is shown separately, in mono). */
export const dsNumber = (value: number, digits = 0) =>
  new Intl.NumberFormat("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(Math.abs(value))

/** Signed delta with a true minus sign: +1,200 / −1,200. */
export const dsSigned = (value: number, digits = 0) => `${value < 0 ? "−" : "+"}${dsNumber(value, digits)}`

export function MetricTile({
  label,
  value,
  unit,
  delta,
  deltaTone = "neutral",
  caption,
  marker,
  icon,
  className,
  ...props
}: Omit<React.ComponentProps<"div">, "children"> & {
  label: React.ReactNode
  value: React.ReactNode
  unit?: React.ReactNode
  delta?: React.ReactNode
  deltaTone?: MetricTone
  caption?: React.ReactNode
  marker?: MetricMarker
  /** Optional 14px monochrome glyph beside the label. Never carries status. */
  icon?: React.ReactNode
}) {
  return (
    <div
      data-slot="metric-tile"
      className={cn(
        "flex flex-col gap-1.5 rounded-lg border border-border bg-card px-4 py-3 shadow-ds-1",
        marker && "border-t-[3px]",
        marker && MARKER[marker],
        className,
      )}
      {...props}
    >
      <span className="ds-eyebrow flex items-center gap-1.5 [&_svg]:size-3.5 [&_svg]:shrink-0">
        {icon}
        {label}
      </span>
      <span className="flex items-baseline gap-[5px]">
        <span className="font-mono text-[30px] font-semibold leading-[1.05] tracking-[-0.01em] tabular-nums text-foreground">{value}</span>
        {unit && <span className="font-mono text-[11px] font-medium text-muted-foreground">{unit}</span>}
        {delta && <span className={cn("ml-auto font-mono text-[11px] font-medium tabular-nums", TONE[deltaTone])}>{delta}</span>}
      </span>
      {caption && <span className="text-xs leading-[1.35] text-muted-foreground">{caption}</span>}
    </div>
  )
}
