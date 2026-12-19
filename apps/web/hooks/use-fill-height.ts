"use client";

import { useEffect, useState, type RefObject } from "react";

/** The dashboard's scrolling <main>: the outermost one, as some pages nest their own <main> inside it. */
function scrollingMain(el: HTMLElement): HTMLElement | null {
  let main = el.closest("main");
  while (main?.parentElement?.closest("main")) main = main.parentElement.closest("main");
  return main;
}

/**
 * Sizes a scrolling box to fill the rest of the dashboard's <main> area, so the page itself does not scroll
 * and the box's sticky header stays where it is: one scroll bar.
 * `footer` is what sits below the box, if anything; `gap` is the space between the box and the footer
 * (or the bottom of the page). Re-fits when the window or anything above the box changes size.
 * Never smaller than 240px.
 */
export function useFillHeight(footer?: RefObject<HTMLElement | null>, gap = 12) {
  const [box, setBox] = useState<HTMLElement | null>(null);
  const [maxHeight, setMaxHeight] = useState<number | undefined>(undefined);
  useEffect(() => {
    const main = box ? scrollingMain(box) : null;
    if (!box || !main) return;
    const fit = () => {
      const top = box.getBoundingClientRect().top - main.getBoundingClientRect().top + main.scrollTop;
      const below = (footer?.current?.offsetHeight ?? 0) + gap + parseFloat(getComputedStyle(main).paddingBottom);
      setMaxHeight(Math.max(240, Math.floor(main.clientHeight - top - below)));
    };
    const first = requestAnimationFrame(fit);
    const watch = new ResizeObserver(fit);
    watch.observe(main);
    if (main.firstElementChild) watch.observe(main.firstElementChild);
    // Everything above the box: a toolbar that wraps or a banner that opens moves the box down.
    for (let el: HTMLElement | null = box; el && el !== main; el = el.parentElement) {
      for (let sib = el.previousElementSibling; sib; sib = sib.previousElementSibling) watch.observe(sib);
    }
    return () => {
      cancelAnimationFrame(first);
      watch.disconnect();
    };
  }, [box, footer, gap]);
  /** Ref for the box, and the max height to put on it. */
  return [setBox, maxHeight] as const;
}
