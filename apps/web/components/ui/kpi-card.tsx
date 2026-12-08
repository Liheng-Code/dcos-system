"use client";

import Link from "next/link";
import { cn } from "@/lib/utils";
import { type LucideIcon } from "lucide-react";

// Styled to the DCOS Design System MetricTile (components/ui/metric-tile.tsx):
// mono uppercase eyebrow, 30px mono value, mono trend line, hairline card,
// 4px radius, shadow-1. Props are unchanged for existing callers:
// - `icon` renders as a 14px monochrome glyph beside the label (icons never
//   carry status in the system), so `iconColor`/`iconBg` are ignored.
// - `gradient`/`accentClass` draw the 3px top marker the system allows; module
//   sweeps should replace gradients with a single status colour.
// - A linked card raises shadow-1 → shadow-2 on hover and never moves.

interface KPICardProps {
  label: string;
  value: string | number;
  icon?: LucideIcon;
  iconColor?: string;
  iconBg?: string;
  trend?: "up" | "down" | "flat";
  trendLabel?: string;
  subtitle?: string;
  href?: string;
  accentClass?: string;
  gradient?: string;
  className?: string;
}

const TREND_TONE = {
  up: "text-status-ontrack-fg",
  down: "text-status-blocked-fg",
  flat: "text-muted-foreground",
} as const;

const TREND_SIGN = { up: "▲", down: "▼", flat: "–" } as const;

export function KPICard({
  label,
  value,
  icon: Icon,
  trend,
  trendLabel,
  subtitle,
  href,
  accentClass,
  gradient,
  className,
}: KPICardProps) {
  const body = (
    <>
      {gradient ? (
        <div aria-hidden className={cn("h-[3px] shrink-0", gradient)} />
      ) : (
        accentClass && <div aria-hidden className={cn("h-[3px] shrink-0", accentClass)} />
      )}
      <div className="flex flex-1 flex-col gap-1.5 px-4 py-3">
        <p className="ds-eyebrow flex items-center gap-1.5">
          {Icon && <Icon aria-hidden className="size-3.5 shrink-0" />}
          <span className="truncate">{label}</span>
        </p>

        <p className="font-mono text-[30px] font-semibold leading-[1.05] tracking-[-0.01em] tabular-nums text-foreground">{value}</p>

        {(trend || subtitle) && (
          <div className="mt-auto flex items-center justify-between gap-2 text-xs leading-[1.35]">
            {trend ? (
              <span className={cn("inline-flex items-center gap-1 font-mono text-[11px] font-medium tabular-nums", TREND_TONE[trend])}>
                <span aria-hidden className="text-[9px]">{TREND_SIGN[trend]}</span>
                {trendLabel}
              </span>
            ) : (
              <span className="truncate text-muted-foreground">{subtitle}</span>
            )}
            {trend && subtitle && <span className="truncate text-muted-foreground">{subtitle}</span>}
          </div>
        )}
      </div>
    </>
  );

  const frame = "flex flex-col overflow-hidden rounded-lg border border-border bg-card text-card-foreground shadow-ds-1";

  if (href) {
    return (
      <Link
        href={href}
        className={cn(frame, "transition-shadow duration-[90ms] hover:shadow-ds-2 focus-visible:outline-none focus-visible:shadow-ds-focus", className)}
      >
        {body}
      </Link>
    );
  }

  return <div className={cn(frame, className)}>{body}</div>;
}
