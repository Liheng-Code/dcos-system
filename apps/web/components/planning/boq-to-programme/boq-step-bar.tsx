"use client";

// Small ① ② ③ ④ bar shown in the header of each BOQ to Programme step page, so the planner always sees where
// the page sits in the flow and can go back to the overview. Links only; no data.

import Link from "next/link";
import { cn } from "@/lib/utils";
import { BOQ_STEP_HREF } from "@/lib/planning/boq-programme/boq-steps";

const STEPS = [
  { n: "①", label: "Link BOQ", href: BOQ_STEP_HREF.suggest },
  { n: "②", label: "Check", href: BOQ_STEP_HREF.check },
  { n: "③", label: "Generate", href: BOQ_STEP_HREF.generate },
  { n: "④", label: "Requirements", href: BOQ_STEP_HREF.requirements },
] as const;

export type BoqStepNumber = 1 | 2 | 3 | 4;

export function BoqStepBar({ current }: { current: BoqStepNumber }) {
  return (
    <nav aria-label="BOQ to Programme steps" className="flex items-center gap-1 text-xs">
      <Link href={BOQ_STEP_HREF.overview} className="mr-1 font-medium text-text-link hover:underline">BOQ to Programme</Link>
      {STEPS.map((s, i) => {
        const active = i + 1 === current;
        return (
          <Link
            key={s.href}
            href={s.href}
            aria-current={active ? "step" : undefined}
            className={cn(
              "rounded-sm px-1.5 py-0.5 transition-colors",
              active ? "bg-surface-selected font-semibold text-text-strong" : "text-muted-foreground hover:bg-surface-hover hover:text-foreground",
            )}
          >
            {s.n} {s.label}
          </Link>
        );
      })}
    </nav>
  );
}
