"use client";

// A fixed-height window onto a large chart: mouse wheel zooms at the pointer, dragging
// (left or middle button) moves the chart, and "Fit" shows all of it.

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Maximize2, Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { fitView, zoomAt, type View } from "@/lib/hr/org-chart-view";
import { cn } from "@/lib/utils";

// Opening a large chart shrunk to fit would be unreadable, so it starts no smaller than this.
const OPENING_MIN_ZOOM = 0.5;
const DRAG_THRESHOLD = 4;

export function ZoomCanvas({ fitKey, children }: { fitKey: string; children: ReactNode }) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ startX: number; startY: number; viewX: number; viewY: number; moved: boolean } | null>(null);
  const suppressClick = useRef(false);
  const [view, setView] = useState<View>({ zoom: 1, x: 16, y: 16 });
  const [dragging, setDragging] = useState(false);

  const fit = useCallback((minZoom?: number) => {
    const viewport = viewportRef.current;
    const content = contentRef.current;
    if (!viewport || !content) return;
    setView(
      fitView(
        { width: viewport.clientWidth, height: viewport.clientHeight },
        { width: content.offsetWidth, height: content.offsetHeight },
        minZoom,
      ),
    );
  }, []);

  useEffect(() => {
    const frame = requestAnimationFrame(() => fit(OPENING_MIN_ZOOM));
    return () => cancelAnimationFrame(frame);
  }, [fit, fitKey]);

  // Added by hand: React's onWheel is passive, so it cannot stop the page from scrolling.
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    function onWheel(event: WheelEvent) {
      event.preventDefault();
      const rect = viewport!.getBoundingClientRect();
      const point = { x: event.clientX - rect.left, y: event.clientY - rect.top };
      const delta = event.deltaMode === 1 ? event.deltaY * 33 : event.deltaY;
      setView((current) => zoomAt(current, point, current.zoom * Math.exp(-delta * 0.0015)));
    }
    viewport.addEventListener("wheel", onWheel, { passive: false });
    return () => viewport.removeEventListener("wheel", onWheel);
  }, []);

  function zoomByStep(factor: number) {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const centre = { x: viewport.clientWidth / 2, y: viewport.clientHeight / 2 };
    setView((current) => zoomAt(current, centre, current.zoom * factor));
  }

  function endDrag() {
    suppressClick.current = drag.current?.moved ?? false;
    drag.current = null;
    setDragging(false);
  }

  return (
    <div className="relative">
      <div
        ref={viewportRef}
        className={cn(
          "relative h-[calc(100vh-16rem)] min-h-[480px] touch-none select-none overflow-hidden rounded-lg border border-border bg-muted/20",
          dragging ? "cursor-grabbing" : "cursor-grab",
        )}
        onPointerDown={(event) => {
          if (event.button !== 0 && event.button !== 1) return;
          if (event.button === 1) event.preventDefault(); // no browser auto-scroll
          suppressClick.current = false;
          drag.current = { startX: event.clientX, startY: event.clientY, viewX: view.x, viewY: view.y, moved: false };
        }}
        onPointerMove={(event) => {
          const current = drag.current;
          if (!current) return;
          const dx = event.clientX - current.startX;
          const dy = event.clientY - current.startY;
          if (!current.moved) {
            if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
            current.moved = true;
            // Captured only once it is a drag, so a plain click still reaches the card.
            event.currentTarget.setPointerCapture(event.pointerId);
            setDragging(true);
          }
          setView((v) => ({ ...v, x: current.viewX + dx, y: current.viewY + dy }));
        }}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onClickCapture={(event) => {
          if (!suppressClick.current) return;
          suppressClick.current = false;
          event.stopPropagation();
          event.preventDefault();
        }}
        // Tabbing to a hidden card would scroll the clipped box and offset the zoom maths.
        onScroll={(event) => {
          event.currentTarget.scrollTop = 0;
          event.currentTarget.scrollLeft = 0;
        }}
      >
        <div
          ref={contentRef}
          className="absolute left-0 top-0 w-max origin-top-left"
          style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})` }}
        >
          {children}
        </div>
      </div>

      <div className="absolute bottom-3 right-3 flex items-center gap-1 rounded-lg border border-border bg-background p-1 shadow-ds-2">
        <Button variant="ghost" size="sm" onClick={() => zoomByStep(1 / 1.2)} aria-label="Zoom out">
          <Minus className="h-4 w-4" />
        </Button>
        <span className="w-12 text-center text-xs text-muted-foreground">{Math.round(view.zoom * 100)}%</span>
        <Button variant="ghost" size="sm" onClick={() => zoomByStep(1.2)} aria-label="Zoom in">
          <Plus className="h-4 w-4" />
        </Button>
        <Button variant="ghost" size="sm" onClick={() => fit()} className="gap-1.5" title="Show the whole chart">
          <Maximize2 className="h-4 w-4" />
          Fit
        </Button>
      </div>
    </div>
  );
}
