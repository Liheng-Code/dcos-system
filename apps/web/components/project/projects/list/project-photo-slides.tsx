"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

const SHOW_MS = 4500;

/** A project's photos, fading from one to the next by themselves. Holds while the pointer is on them. */
export function ProjectPhotoSlides({ urls }: { urls: string[] }) {
  const [index, setIndex] = useState(0);
  const [held, setHeld] = useState(false);
  const count = urls.length;
  const current = count ? index % count : 0;

  useEffect(() => {
    if (count < 2 || held || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    // A little random, so the cards on a page don't all switch at once.
    const timer = setTimeout(() => setIndex((current + 1) % count), SHOW_MS + Math.random() * 1500);
    return () => clearTimeout(timer);
  }, [current, count, held]);

  return (
    <div className="relative h-full w-full" onMouseEnter={() => setHeld(true)} onMouseLeave={() => setHeld(false)}>
      {urls.map((url, i) => (
        // A private, already small image behind a temporary link: next/image has nothing to add.
        // eslint-disable-next-line @next/next/no-img-element
        <img key={url} src={url} alt="" loading="lazy" data-current={i === current || undefined}
          className={cn("absolute inset-0 h-full w-full object-cover transition-[opacity,scale] duration-1000 ease-in-out",
            i === current ? "scale-100 opacity-100" : "scale-105 opacity-0")} />
      ))}
      {count > 1 && (
        <div className="absolute inset-x-0 bottom-1.5 flex justify-center">
          <div className="flex rounded-full bg-black/45 px-1">
            {urls.map((url, i) => (
              <button key={url} type="button" aria-label={`Photo ${i + 1} of ${count}`} aria-current={i === current || undefined}
                onClick={(e) => { e.preventDefault(); e.stopPropagation(); setIndex(i); }} className="cursor-pointer px-1 py-1.5">
                <span className={cn("block h-1.5 rounded-full bg-white transition-all duration-300", i === current ? "w-4" : "w-1.5 opacity-60")} />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
