"use client";

import Link from "next/link";
import { ArrowRight, ChevronRight } from "lucide-react";
import { HubLoading, useHubModules } from "@/components/dashboard/module-hub";
import type { ModuleManifest } from "@/lib/modules/types";

/**
 * "By workflow" hub view: the same modules as the grid, grouped by where they
 * sit in a construction job. Grouping only — every module the user may open is
 * still shown, and nothing is hidden by project phase.
 */
type Entry = {
  key: string;
  /** Overrides the module's own description for this stage. */
  note?: string;
  /** Overrides the module's link for this stage (always a route the module owns). */
  href?: string;
};

type Stage = { title: string; purpose: string; entries: Entry[] };

const STAGES: Stage[] = [
  {
    title: "Win the work",
    purpose: "Price the job and submit the tender",
    entries: [{ key: "qs", note: "Tenders, estimating and bid evaluation", href: "/dashboard/tenders" }],
  },
  {
    title: "Design and plan",
    purpose: "Fix what to build and when",
    entries: [{ key: "design" }, { key: "planning" }, { key: "document_control" }],
  },
  {
    title: "Build",
    purpose: "Buy, deliver and build on site",
    entries: [{ key: "construction" }, { key: "procurement" }, { key: "inventory" }],
  },
  {
    title: "Control and pay",
    purpose: "Track cost, progress and payment",
    entries: [
      { key: "qs", note: "Cost control, payments and contract admin" },
      { key: "project" },
      { key: "reporting" },
    ],
  },
  {
    title: "Run the company",
    purpose: "People, money and set-up",
    entries: [{ key: "hr" }, { key: "account" }, { key: "administration" }],
  },
];

export function ModuleWorkflow() {
  const { loading, modules, hrefFor } = useHubModules();
  if (loading) return <HubLoading />;

  const byKey = new Map(modules.map((m) => [m.key, m]));
  const placed = new Set(STAGES.flatMap((s) => s.entries.map((e) => e.key)));
  // A module added later without a stage still shows, so the view never hides one.
  const unplaced = modules.filter((m) => !placed.has(m.key));
  const stages: Stage[] = unplaced.length
    ? [...STAGES, { title: "Other", purpose: "Not yet placed in a stage", entries: unplaced.map((m) => ({ key: m.key })) }]
    : STAGES;

  return (
    <ol className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
      {stages.map((stage, i) => {
        const rows = stage.entries
          .map((e) => ({ e, m: byKey.get(e.key) }))
          .filter((r): r is { e: Entry; m: ModuleManifest } => r.m != null);
        if (rows.length === 0) return null;
        const last = i === stages.length - 1;
        return (
          <li key={stage.title} className="flex flex-col">
            <div className="mb-3 flex items-center gap-2">
              <span className="font-mono text-[11px] font-medium tracking-[0.09em] text-text-muted">
                {String(i + 1).padStart(2, "0")}
              </span>
              <h2 className="font-display text-sm font-semibold text-text-strong">{stage.title}</h2>
              {!last && (
                <span aria-hidden="true" className="ml-auto hidden items-center text-text-faint xl:flex">
                  <span className="h-px w-6 bg-line-strong" />
                  <ChevronRight className="-ml-1 h-4 w-4" />
                </span>
              )}
            </div>
            <p className="mb-3 text-xs text-text-muted">{stage.purpose}</p>
            <div className="flex flex-1 flex-col gap-2 rounded-lg border border-line-hairline bg-surface-sunken/60 p-2">
              {rows.map(({ e, m }) => {
                const Icon = m.hub.icon;
                return (
                  <Link
                    key={`${stage.title}-${m.key}`}
                    href={e.href ?? hrefFor(m)}
                    className="group flex items-start gap-3 rounded-md border border-line-hairline bg-surface-card p-3 shadow-ds-1 transition-shadow duration-[90ms] hover:shadow-ds-2 focus-visible:outline-none focus-visible:shadow-ds-focus"
                  >
                    <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md ${m.hub.gradient}`}>
                      <Icon className="h-4 w-4 text-text-body" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1 font-display text-sm font-semibold text-text-strong">
                        {m.hub.title}
                        <ArrowRight className="h-3.5 w-3.5 text-text-faint opacity-0 transition-opacity duration-[90ms] group-hover:opacity-100" />
                      </span>
                      <span className="mt-0.5 block text-xs leading-relaxed text-text-muted">
                        {e.note ?? m.hub.description}
                      </span>
                    </span>
                  </Link>
                );
              })}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
