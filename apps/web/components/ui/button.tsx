import type React from "react"
import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const buttonVariants = cva(
  // DCOS Design System button: 3px radius, fixed 28/34/42 heights, signal focus
  // ring; hover darkens one step, press darkens another; nothing moves or scales.
  "group/button inline-flex shrink-0 items-center justify-center rounded-md border border-transparent bg-clip-padding text-sm font-medium whitespace-nowrap transition-[background-color,border-color,color,box-shadow] duration-[90ms] outline-none select-none focus-visible:border-ring focus-visible:shadow-ds-focus disabled:pointer-events-none disabled:bg-action-disabled-bg disabled:text-action-disabled-text disabled:border-line-hairline aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-action-primary text-text-inverse hover:bg-action-primary-hover active:bg-action-primary-active",
        outline:
          "border-line-strong bg-surface-card text-text-strong hover:bg-surface-hover active:bg-surface-active aria-expanded:bg-surface-active",
        secondary:
          "bg-action-secondary text-text-inverse hover:bg-action-secondary-hover active:bg-action-secondary-active aria-expanded:bg-action-secondary-active",
        ghost:
          "text-text-body hover:bg-surface-hover hover:text-text-strong active:bg-surface-active aria-expanded:bg-surface-active aria-expanded:text-text-strong",
        destructive:
          "bg-action-danger text-text-inverse hover:bg-action-danger-hover active:bg-action-danger-hover focus-visible:border-action-danger focus-visible:shadow-[0_0_0_3px_rgba(194,51,31,0.28)]",
        link: "h-auto px-0 text-link underline-offset-2 hover:text-link-hover hover:underline",
      },
      size: {
        default:
          "h-[34px] gap-1.5 px-3 has-data-[icon=inline-end]:pr-2.5 has-data-[icon=inline-start]:pl-2.5",
        xs: "h-6 gap-1 px-2 text-xs has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-7 gap-1 px-2.5 text-[13px] has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3.5",
        lg: "h-[42px] gap-2 px-4 text-[15px] has-data-[icon=inline-end]:pr-3 has-data-[icon=inline-start]:pl-3",
        icon: "size-[34px]",
        "icon-xs":
          "size-6 [&_svg:not([class*='size-'])]:size-3",
        "icon-sm":
          "size-7 [&_svg:not([class*='size-'])]:size-3.5",
        "icon-lg": "size-[42px]",
      },
    },
    compoundVariants: [
      // Row-action trash icons stay quiet: red glyph, tinted hover, no solid block.
      ...(["icon", "icon-xs", "icon-sm", "icon-lg"] as const).map((size) => ({
        variant: "destructive" as const,
        size,
        class: "bg-transparent text-tone-danger-fg hover:bg-tone-danger-bg active:bg-tone-danger-bg",
      })),
    ],
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  asChild,
  children,
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const isUsingRender = asChild || ("render" in props)
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...(asChild ? { render: children as React.ReactElement } : { children })}
      {...props}
      nativeButton={isUsingRender ? false : undefined}
    />
  )
}

export { Button, buttonVariants }
