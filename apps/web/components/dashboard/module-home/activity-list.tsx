"use client";

import Link from "next/link";
import { History } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { ModuleHomePanel } from "./module-home";

// "Recent activity" on a module home page: newest first, at most `max` rows.

export interface ActivityEntry {
  id: string;
  /** ISO timestamp. */
  when: string;
  text: string;
  /** Secondary text, e.g. a status. */
  detail?: string;
  href?: string;
}

function formatWhen(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short" }) +
    " " + d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

export function ActivityList({
  entries,
  loading,
  max = 5,
  title = "Recent activity",
}: {
  entries: ActivityEntry[];
  loading?: boolean;
  max?: number;
  title?: string;
}) {
  const rows = [...entries].sort((a, b) => b.when.localeCompare(a.when)).slice(0, max);

  return (
    <ModuleHomePanel title={title} icon={History}>
      {loading ? (
        <div className="space-y-2 p-2">
          <Skeleton className="h-8" />
          <Skeleton className="h-8" />
          <Skeleton className="h-8" />
        </div>
      ) : rows.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">Nothing recent.</p>
      ) : (
        <ul>
          {rows.map((e) => {
            const row = (
              <>
                <span className="w-[92px] shrink-0 font-mono text-[11px] tabular-nums text-text-faint">{formatWhen(e.when)}</span>
                <span className="min-w-0 flex-1 truncate text-sm text-text-body">{e.text}</span>
                {e.detail && <span className="shrink-0 text-xs text-muted-foreground">{e.detail}</span>}
              </>
            );
            const cls = "flex items-center gap-3 rounded-md px-2 py-2";
            return (
              <li key={e.id}>
                {e.href ? (
                  <Link
                    href={e.href}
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
