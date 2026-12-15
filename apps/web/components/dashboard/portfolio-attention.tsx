"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ChartCard } from "@/components/dashboard/chart-card";
import { useProject } from "@/components/dashboard/project-context";
import { StatusPill } from "@/components/ui/status-pill";
import type { PortfolioFilters } from "@/lib/portfolio-filters";
import { attentionDetail, attentionHref, getPortfolioAttention, type AttentionFeed, type AttentionFeedItem } from "@/lib/portfolio-attention-service";

// Needs attention (doc 02-01-00-01, phase 3): what is stuck across all current delivery projects.
// Approvals waiting longer than the amber limit, open HSE incidents, overdue tasks. Worst and oldest first.
// Clicking an item selects its project and opens the page where it is handled.
// Phase C4 (section 7): a bar per project above the list, issues stacked critical / at risk; clicking a bar
// filters the list to that project. One issue = one line of the feed (overdue tasks of a project are one line).

const LIMIT = 20;
/** The RPC's own maximum: the chart counts these, the list shows the first LIMIT. */
const FETCH = 100;
const CHART_ROWS = 8;

interface ProjectIssues {
  id: string;
  code: string;
  name: string;
  red: number;
  amber: number;
  approvals: number;
  hse: number;
  tasks: number;
}

function byProject(items: AttentionFeedItem[]): ProjectIssues[] {
  const m = new Map<string, ProjectIssues>();
  for (const i of items) {
    const p = m.get(i.project_id) ?? { id: i.project_id, code: i.project_code, name: i.project_name, red: 0, amber: 0, approvals: 0, hse: 0, tasks: 0 };
    p[i.level] += 1;
    if (i.kind === "approval") p.approvals += 1;
    else if (i.kind === "hse") p.hse += 1;
    else p.tasks += i.count;
    m.set(i.project_id, p);
  }
  return [...m.values()].sort((a, b) => b.red - a.red || b.red + b.amber - (a.red + a.amber) || a.name.localeCompare(b.name));
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
function breakdown(p: ProjectIssues): string {
  const parts: string[] = [];
  if (p.approvals) parts.push(plural(p.approvals, "approval past its limit", "approvals past their limit"));
  if (p.hse) parts.push(plural(p.hse, "open HSE incident", "open HSE incidents"));
  if (p.tasks) parts.push(plural(p.tasks, "overdue task", "overdue tasks"));
  return parts.join(", ");
}

function IssuesChart({ rows, picked, onPick }: { rows: ProjectIssues[]; picked: string | null; onPick: (id: string | null) => void }) {
  const shown = rows.slice(0, CHART_ROWS);
  const max = Math.max(1, ...shown.map((r) => r.red + r.amber));
  return (
    <div className="mb-4 border-b border-border pb-4">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-medium uppercase tracking-wide text-text-muted">Issues by project</p>
        <span className="flex gap-3 text-xs text-text-muted">
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="size-2.5 rounded-[2px] bg-status-blocked-dot" /> Critical
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="size-2.5 rounded-[2px] bg-status-atrisk-dot" /> At risk
          </span>
        </span>
      </div>
      <ul className="@container flex flex-col gap-0.5">
        {shown.map((r) => {
          const on = picked === r.id;
          return (
            <li key={r.id}>
              <button
                type="button"
                aria-pressed={on}
                onClick={() => onPick(on ? null : r.id)}
                title={breakdown(r)}
                className={`grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 @lg:grid-cols-[minmax(0,160px)_1fr_72px] rounded px-2 py-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${on ? "bg-muted" : "hover:bg-muted/40"}`}
              >
                <span className="min-w-0">
                  <span className="block truncate text-sm">{r.name}</span>
                  <span className="block font-mono text-[11px] text-text-muted">{r.code}</span>
                </span>
                <span className="order-last col-span-2 flex h-3.5 gap-0.5 @lg:order-none @lg:col-span-1" aria-hidden="true">
                  {r.red > 0 && <span className="h-full rounded-l-[2px] bg-status-blocked-dot last:rounded-r-[4px]" style={{ width: `${(r.red / max) * 100}%` }} />}
                  {r.amber > 0 && <span className="h-full rounded-r-[4px] bg-status-atrisk-dot first:rounded-l-[2px]" style={{ width: `${(r.amber / max) * 100}%` }} />}
                </span>
                <span className="text-right font-mono text-xs">
                  {r.red + r.amber}
                  <span className="sr-only">: {r.red} critical, {r.amber} at risk. {breakdown(r)}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {rows.length > shown.length && <p className="mt-1 px-2 text-xs text-text-muted">{rows.length - shown.length} more project{rows.length - shown.length === 1 ? "" : "s"} with fewer issues.</p>}
    </div>
  );
}

export function PortfolioAttention({ className, filters }: { className?: string; filters: PortfolioFilters }) {
  const router = useRouter();
  const { setSelectedProjectId } = useProject();
  const [feed, setFeed] = useState<AttentionFeed | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const projects = useMemo(() => byProject(feed?.items ?? []), [feed]);
  const pickedProject = projects.find((p) => p.id === picked) ?? null;
  const items = (feed?.items ?? []).filter((i) => !pickedProject || i.project_id === pickedProject.id).slice(0, LIMIT);

  useEffect(() => {
    let alive = true;
    getPortfolioAttention(FETCH, filters)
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
          ? `${feed.red} critical, ${feed.amber} at risk across all current projects${feed.total > feed.items.length ? `. Counts below use the worst ${feed.items.length} of ${feed.total}.` : "."} Click a project to filter the list.`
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
        <>
        {projects.length > 1 && <IssuesChart rows={projects} picked={pickedProject?.id ?? null} onPick={setPicked} />}
        {pickedProject && (
          <p className="mb-2 flex items-center justify-between gap-2 text-xs text-text-muted">
            <span>
              {pickedProject.code} · {pickedProject.name}: {breakdown(pickedProject)}
            </span>
            <button type="button" onClick={() => setPicked(null)} className="shrink-0 underline hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              Show all projects
            </button>
          </p>
        )}
        <ul className="divide-y divide-border">
          {items.map((i, idx) => (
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
        {(feed?.items.length ?? 0) > items.length && !pickedProject && (
          <p className="mt-2 text-xs text-text-muted">Showing the worst {items.length}. Pick a project above to see all of its issues.</p>
        )}
        </>
      )}
    </ChartCard>
  );
}
