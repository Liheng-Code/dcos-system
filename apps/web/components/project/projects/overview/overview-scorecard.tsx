"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { ChartCard } from "@/components/dashboard/chart-card";
import { useProject } from "@/components/dashboard/project-context";
import { cn } from "@/lib/utils";
import type { Rag } from "@/lib/portfolio-health";
import type { ScorecardRow } from "@/lib/project/projects/overview-scorecard";

// Block C of the Overview cockpit, phase O4 (doc 02-01-00-02): one line per discipline in use, with its colour,
// the reason and a link to where the work is done. Disciplines without records are listed as "not in use yet".
// Rules: lib/project/projects/overview-scorecard.ts. The caller leaves out disciplines the user cannot open.

const RAG: Record<Rag, { dot: string; label: string }> = {
  green: { dot: "bg-status-ontrack-dot", label: "On track" },
  amber: { dot: "bg-status-atrisk-dot", label: "At risk" },
  red: { dot: "bg-status-blocked-dot", label: "Needs action" },
};

function Target({ row, projectId, onOpenTab, className, children }: {
  row: ScorecardRow; projectId: string; onOpenTab: (tab: string) => void; className: string; children: ReactNode;
}) {
  const { setSelectedProjectId } = useProject();
  if ("tab" in row.target) {
    const tab = row.target.tab;
    return <button type="button" onClick={() => onOpenTab(tab)} className={className}>{children}</button>;
  }
  return <Link href={row.target.href} onClick={() => setSelectedProjectId(projectId)} className={className}>{children}</Link>;
}

export function OverviewScorecard({ rows, projectId, onOpenTab }: {
  rows: ScorecardRow[]; projectId: string; onOpenTab: (tab: string) => void;
}) {
  const shown = rows.filter((r) => r.state !== "not_started");
  const unused = rows.filter((r) => r.state === "not_started");
  const counts = (["red", "amber", "green"] as Rag[]).map((k) => ({ k, n: shown.filter((r) => r.rag === k).length })).filter((c) => c.n > 0);

  return (
    <ChartCard title="Discipline scorecard" description={counts.length ? counts.map((c) => `${c.n} ${RAG[c.k].label.toLowerCase()}`).join(" · ") : "Nothing rated yet"}>
      <div className="flex flex-col gap-3">
        {shown.length > 0 && (
          <ul className="-mx-2 divide-y divide-border">
            {shown.map((r) => (
              <li key={r.key}>
                <Target row={r} projectId={projectId} onOpenTab={onOpenTab}
                  className="flex w-full items-center gap-3 rounded-md px-2 py-1.5 text-left hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <span
                    aria-hidden="true"
                    className={cn("size-2.5 shrink-0 self-start mt-1.5 rounded-full", r.rag ? RAG[r.rag].dot : "border border-line-strong")}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium">{r.label}</span>
                    <span className="block text-xs text-text-muted">
                      <span className="sr-only">{r.state === "no_access" ? "Not shown" : r.rag ? RAG[r.rag].label : "Not rated"}: </span>
                      {r.reason}
                    </span>
                  </span>
                  <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-text-muted" />
                </Target>
              </li>
            ))}
          </ul>
        )}
        {unused.length > 0 && (
          <div>
            <p className="mb-1.5 text-xs text-text-muted">Not in use on this project yet</p>
            <ul className="flex flex-wrap gap-1.5">
              {unused.map((r) => (
                <li key={r.key}>
                  <Target row={r} projectId={projectId} onOpenTab={onOpenTab}
                    className="inline-flex h-7 items-center rounded-full border border-dashed border-line-strong px-2.5 text-xs text-text-muted hover:bg-muted/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    <span title={r.reason}>{r.label}</span>
                  </Target>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </ChartCard>
  );
}
