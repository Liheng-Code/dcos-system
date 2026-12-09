"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ChartCard } from "@/components/dashboard/chart-card";
import { useProject } from "@/components/dashboard/project-context";
import { StatusPill } from "@/components/ui/status-pill";
import type { PortfolioFilters } from "@/lib/portfolio-filters";
import { attentionDetail, attentionHref, getPortfolioAttention, type AttentionFeed } from "@/lib/portfolio-attention-service";

// Needs attention (doc 02-01-00-01, phase 3): what is stuck across all current delivery projects.
// Approvals waiting longer than the amber limit, open HSE incidents, overdue tasks. Worst and oldest first.
// Clicking an item selects its project and opens the page where it is handled.

const LIMIT = 20;

export function PortfolioAttention({ className, filters }: { className?: string; filters: PortfolioFilters }) {
  const router = useRouter();
  const { setSelectedProjectId } = useProject();
  const [feed, setFeed] = useState<AttentionFeed | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    getPortfolioAttention(LIMIT, filters)
      .then((f) => alive && setFeed(f))
      .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : "Could not load the attention feed"));
    return () => {
      alive = false;
    };
  }, [filters]);

  return (
    <ChartCard
      title="Needs attention"
      description={
        feed
          ? `${feed.red} critical, ${feed.amber} at risk across all current projects${feed.total > feed.items.length ? `. Showing the worst ${feed.items.length} of ${feed.total}.` : "."}`
          : "Approvals waiting, open incidents, overdue tasks"
      }
      className={className}
      loading={!feed && !error}
      empty={!!feed && feed.items.length === 0}
      emptyText="Nothing is stuck. No approval is past its limit, no incident is open and no task is overdue."
    >
      {error ? (
        <p className="text-sm text-status-blocked-fg">{error}</p>
      ) : (
        <ul className="divide-y divide-border">
          {feed?.items.map((i, idx) => (
            <li key={`${i.kind}-${i.id ?? i.project_id}-${idx}`}>
              <button
                type="button"
                onClick={() => {
                  setSelectedProjectId(i.project_id);
                  router.push(attentionHref(i));
                }}
                className="flex w-full items-start gap-3 py-2 text-left hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <StatusPill status={i.level === "red" ? "blocked" : "atrisk"} label={i.level === "red" ? "Critical" : "At risk"} size="sm" className="mt-0.5" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{i.label}</span>
                  <span className="block truncate text-xs text-text-muted">{attentionDetail(i)}</span>
                </span>
                <span className="hidden max-w-[40%] shrink-0 truncate text-right font-mono text-xs text-text-muted sm:block">
                  {i.project_code} · {i.project_name}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </ChartCard>
  );
}
