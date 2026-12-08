"use client";

import Link from "next/link";
import { AlertTriangle, ArrowRight, CheckCircle2 } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { ModuleHomePanel } from "./module-home";

// "Needs attention" on a module home page. Same tones and chip styling as the
// landing page's My work (components/dashboard/module-my-work.tsx):
//   blocked = overdue / over budget, atrisk = waiting on someone, live = in progress.
// Rows are neutral; only the count chip carries the colour.

export type AttentionTone = "blocked" | "atrisk" | "live";

export interface AttentionItem {
  label: string;
  /** Shown in the chip. Use a string for non-counts, e.g. "!" or "$12K". */
  count: number | string;
  tone: AttentionTone;
  href?: string;
  hint?: string;
}

const TONE: Record<AttentionTone, string> = {
  blocked: "bg-status-blocked-bg text-status-blocked-fg",
  atrisk: "bg-status-atrisk-bg text-status-atrisk-fg",
  live: "bg-status-live-bg text-status-live-fg",
};

const ORDER: AttentionTone[] = ["blocked", "atrisk", "live"];

export function AttentionList({
  items,
  loading,
  title = "Needs attention",
}: {
  items: AttentionItem[];
  loading?: boolean;
  title?: string;
}) {
  const sorted = [...items].sort((a, b) => ORDER.indexOf(a.tone) - ORDER.indexOf(b.tone));

  return (
    <ModuleHomePanel title={title} icon={AlertTriangle}>
      {loading ? (
        <div className="space-y-2 p-2">
          <Skeleton className="h-10" />
          <Skeleton className="h-10" />
        </div>
      ) : sorted.length === 0 ? (
        <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
          <CheckCircle2 aria-hidden className="size-4 text-status-ontrack-dot" />
          All clear: nothing needs attention.
        </div>
      ) : (
        <ul>
          {sorted.map((item) => {
            const row = (
              <>
                <span
                  className={`inline-flex h-6 min-w-7 shrink-0 items-center justify-center rounded-sm px-1.5 font-mono text-xs font-semibold tabular-nums ${TONE[item.tone]}`}
                >
                  {item.count}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-text-strong">{item.label}</span>
                  {item.hint && <span className="block truncate text-xs text-muted-foreground">{item.hint}</span>}
                </span>
                {item.href && <ArrowRight aria-hidden className="size-4 shrink-0 text-text-faint" />}
              </>
            );
            const cls = "flex items-center gap-3 rounded-md px-2 py-2";
            return (
              <li key={item.label}>
                {item.href ? (
                  <Link
                    href={item.href}
                    className={`${cls} transition-colors duration-[90ms] hover:bg-surface-hover focus-visible:outline-none focus-visible:shadow-ds-focus`}
                  >
                    {row}
                  </Link>
                ) : (
                  <div className={cls}>{row}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </ModuleHomePanel>
  );
}
