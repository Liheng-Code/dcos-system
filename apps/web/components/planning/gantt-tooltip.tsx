"use client";

import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";

interface GanttTooltipProps {
  anchorRef: RefObject<HTMLElement | null>;
  visible: boolean;
  children: ReactNode;
}

interface TooltipPosition {
  left: number;
  top: number;
  placement: "top" | "bottom";
}

const GAP_PX = 6;
const VIEWPORT_PADDING_PX = 8;

/**
 * Portals a Gantt bar/milestone hover tooltip to `document.body` using fixed
 * viewport coordinates so it is never clipped by `overflow-auto` containers or
 * hidden behind sticky `GanttHeader` / `todayMarker` stacking contexts.
 */
export function GanttTooltip({ anchorRef, visible, children }: GanttTooltipProps) {
  if (!visible || typeof document === "undefined") {
    return null;
  }

  return <GanttTooltipPortal anchorRef={anchorRef}>{children}</GanttTooltipPortal>;
}

function GanttTooltipPortal({
  anchorRef,
  children,
}: {
  anchorRef: RefObject<HTMLElement | null>;
  children: ReactNode;
}) {
  const tooltipRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<TooltipPosition | null>(null);

  useLayoutEffect(() => {
    const updatePosition = () => {
      const anchor = anchorRef.current;
      if (!anchor) return;
      const rect = anchor.getBoundingClientRect();
      const tipRect = tooltipRef.current?.getBoundingClientRect();
      const tipW = tipRect?.width ?? 0;
      const tipH = tipRect?.height ?? 0;

      // Flip below the bar when there isn't enough room above in the viewport
      // (or when the bar is near the top header).
      const spaceAbove = rect.top - GAP_PX - VIEWPORT_PADDING_PX;
      const spaceBelow = window.innerHeight - rect.bottom - GAP_PX - VIEWPORT_PADDING_PX;
      const placement: "top" | "bottom" =
        tipH > 0 && spaceAbove < tipH && spaceBelow >= spaceAbove ? "bottom" : "top";

      const rawLeft = rect.left + rect.width / 2;
      const halfW = tipW / 2;
      const minLeft = VIEWPORT_PADDING_PX + halfW;
      const maxLeft = Math.max(minLeft, window.innerWidth - VIEWPORT_PADDING_PX - halfW);
      const left = tipW > 0 ? Math.min(Math.max(rawLeft, minLeft), maxLeft) : rawLeft;

      const top = placement === "top" ? rect.top - GAP_PX : rect.bottom + GAP_PX;
      setPos({ left, top, placement });
    };

    updatePosition();
    window.addEventListener("scroll", updatePosition, true);
    window.addEventListener("resize", updatePosition);
    return () => {
      window.removeEventListener("scroll", updatePosition, true);
      window.removeEventListener("resize", updatePosition);
    };
  }, [anchorRef, children]);

  return createPortal(
    <div
      ref={tooltipRef}
      role="tooltip"
      className="pointer-events-none fixed z-[100]"
      style={
        pos
          ? {
              left: pos.left,
              top: pos.top,
              transform:
                pos.placement === "top" ? "translate(-50%, -100%)" : "translate(-50%, 0)",
            }
          : {
              left: -9999,
              top: -9999,
              visibility: "hidden",
            }
      }
    >
      <div className="rounded-lg border border-border bg-popover px-2.5 py-1.5 text-[11px] text-popover-foreground shadow-ds-2 whitespace-nowrap">
        {children}
      </div>
    </div>,
    document.body,
  );
}
