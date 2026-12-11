"use client";

import { useEffect, useState, type RefObject } from "react";

/**
 * Sizes a scrolling box to fill the rest of the dashboard's <main> area, so the page itself does not scroll
 * and the box's sticky header stays where it is: one scroll bar. `footer` is what sits below the box.
 * Re-fits when the window or anything above the box changes size. Never smaller than 240px.
 */
export function useFillHeight(footer: RefObject<HTMLElement | null>) {
  const [box, setBox] = useState<HTMLElement | null>(null);
  const [maxHeight, setMaxHeight] = useState<number | undefined>(undefined);
  useEffect(() => {
    const main = box?.closest("main");
    if (!box || !main) return;
    const fit = () => {
      const top = box.getBoundingClientRect().top - main.getBoundingClientRect().top + main.scrollTop;
      const gap = 12; // space-y-3 between the box and the footer
      const below = (footer.current?.offsetHeight ?? 0) + gap + parseFloat(getComputedStyle(main).paddingBottom);
      setMaxHeight(Math.max(240, Math.floor(main.clientHeight - top - below)));
    };
    const first = requestAnimationFrame(fit);
    const watch = new ResizeObserver(fit);
    watch.observe(main);
    if (main.firstElementChild) watch.observe(main.firstElementChild);
    return () => {
      cancelAnimationFrame(first);
      watch.disconnect();
    };
  }, [box, footer]);
  /** Ref for the box, and the max height to put on it. */
  return [setBox, maxHeight] as const;
}
