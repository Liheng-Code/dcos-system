import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

// DCOS Design System Badge: 18px, 2px radius, label-sm (or mono for counts,
// revisions, IDs). Tones are neutral / accent / info / success / warning /
// danger / inverse; the shadcn names (default, secondary, destructive,
// outline) stay as aliases so existing callers keep compiling.
const badgeVariants = cva(
  "inline-flex h-[18px] items-center gap-1 rounded-sm border border-transparent px-1.5 text-xs leading-none font-medium whitespace-nowrap tracking-[-0.01em] [&_svg]:size-3",
  {
    variants: {
      variant: {
        default: "bg-tone-accent-bg text-tone-accent-fg",
        accent: "bg-tone-accent-bg text-tone-accent-fg",
        secondary: "bg-tone-neutral-bg text-tone-neutral-fg",
        neutral: "bg-tone-neutral-bg text-tone-neutral-fg",
        info: "bg-tone-info-bg text-tone-info-fg",
        success: "bg-tone-success-bg text-tone-success-fg",
        warning: "bg-tone-warning-bg text-tone-warning-fg",
        destructive: "bg-tone-danger-bg text-tone-danger-fg",
        danger: "bg-tone-danger-bg text-tone-danger-fg",
        inverse: "bg-tone-solid-bg text-tone-solid-fg",
        outline: "border-line-strong bg-surface-card text-tone-neutral-fg",
      },
      mono: {
        true: "font-mono text-[11px] tracking-[0.02em] tabular-nums",
        false: "",
      },
    },
    defaultVariants: {
      variant: "default",
      mono: false,
    },
  }
)

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, mono, ...props }: BadgeProps) {
  return (
    <span data-slot="badge" className={cn(badgeVariants({ variant, mono }), className)} {...props} />
  )
}

export { Badge, badgeVariants }
