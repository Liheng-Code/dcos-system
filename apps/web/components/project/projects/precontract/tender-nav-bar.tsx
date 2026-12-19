"use client";

import { Check, ChevronDown, Circle, CircleDot, Minus } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { TENDER_SECTION_GROUPS, type TenderSectionId } from "@/lib/project/projects/project-tabs";
import { tenderNextStep, tenderPageState, tenderPreparationReached, tenderSubmitOpen, tenderWorkOpen, type TenderPageState } from "@/lib/project/projects/tender-progress";
import type { PrecontractCtx } from "./shared";

const STATE_TEXT: Record<TenderPageState, string> = { done: "Done", active: "In progress", todo: "Not started", na: "Not required" };

function StateIcon({ state }: { state: TenderPageState }) {
  if (state === "done") return <Check className="text-status-ontrack-fg" />;
  if (state === "active") return <CircleDot className="text-text-link" />;
  if (state === "na") return <Minus className="text-muted-foreground/60" />;
  return <Circle className="text-muted-foreground/60" />;
}

/**
 * The tender's only navigation bar: the pages in three menus (hover, tap or keyboard). The page where the tender
 * moves on is marked "Next step", with a dot on its menu while another page is open. Workstreams shows once Setup is
 * done and Submit bid once the workstreams are; a later page opened by a direct link still shows its own menu.
 */
export function TenderNavBar({ ctx, current, onSelect, className }: { ctx: PrecontractCtx; current: TenderSectionId; onSelect: (id: TenderSectionId) => void; className?: string }) {
  const next = tenderNextStep(ctx.details, ctx.workstreams);
  const workOpen = tenderWorkOpen(ctx.details, ctx.workstreams);
  const submitOpen = tenderSubmitOpen(ctx.details, ctx.workstreams);
  const required = ctx.workstreams.filter((w) => w.required);
  const completed = required.filter((w) => w.status === "completed").length;
  const shown: Record<string, boolean> = { Setup: true, Workstreams: workOpen, "Submit bid": submitOpen };
  const groups = TENDER_SECTION_GROUPS.filter((g) => shown[g.title] || g.sections.some((s) => s.id === current));
  return (
    <div className={cn("border-b py-2", className)}>
      <nav aria-label="Tender pages" className="flex flex-wrap items-center gap-1">
        {groups.map((g) => {
          const pages = g.sections.map((s) => ({ ...s, state: tenderPageState(s, ctx.details, ctx.workstreams) }));
          const applicable = pages.filter((p) => p.state !== "na");
          const done = pages.filter((p) => p.state === "done").length;
          const page = pages.find((p) => p.id === current);
          const hasNext = !!next && next.section !== current && pages.some((p) => p.id === next.section);
          return (
            <DropdownMenu key={g.title} modal={false}>
              <DropdownMenuTrigger openOnHover delay={60} closeDelay={120}
                className={cn(
                  "inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  page ? "bg-accent text-foreground" : "text-muted-foreground hover:text-foreground",
                )}>
                {g.title}
                {page
                  ? <span className="font-normal text-muted-foreground">· <span className="text-primary">{page.label}</span></span>
                  : <span className="text-xs font-normal tabular-nums text-muted-foreground" title={`${done} of ${applicable.length} pages done`}>{done}/{applicable.length}</span>}
                {hasNext && (
                  <span className="h-2 w-2 rounded-full bg-primary" title={`Next step: ${next.label}`}>
                    <span className="sr-only">Next step: {next.label}</span>
                  </span>
                )}
                <ChevronDown className="h-3.5 w-3.5" />
              </DropdownMenuTrigger>
              <DropdownMenuContent className="w-80">
                {pages.map((p, i) => (
                  <DropdownMenuItem key={p.id} onClick={() => onSelect(p.id)} aria-current={p.id === current ? "page" : undefined}
                    className={cn("gap-2 px-2 py-1.5", p.id === current && "bg-accent font-medium")}>
                    <StateIcon state={p.state} />
                    <span className="flex-1">{g.ordered && <span className="mr-1.5 tabular-nums text-muted-foreground">{i + 1}.</span>}{p.label}</span>
                    {p.id === next?.section
                      ? <span className="text-xs font-medium text-primary">Next step</span>
                      : <span className="text-xs font-normal text-muted-foreground">{STATE_TEXT[p.state]}</span>}
                  </DropdownMenuItem>
                ))}
                {!g.ordered && <p className="mt-1 border-t px-2 py-1.5 text-xs text-muted-foreground">These can be done in any order. Tender Compilation is usually last.</p>}
                {!submitOpen && g.title === "Workstreams" && ctx.details.tender_stage === "tendering" && (
                  <p className="border-t px-2 py-1.5 text-xs text-muted-foreground">
                    Submit bid opens once every required workstream is completed ({completed} of {required.length} done).
                  </p>
                )}
                {!workOpen && g.title === "Setup" && ctx.details.tender_stage !== "closed" && (
                  <p className="mt-1 border-t px-2 py-1.5 text-xs text-muted-foreground">
                    {tenderPreparationReached(ctx.details)
                      ? "Workstreams opens once every required workstream has an owner."
                      : "Workstreams opens after the Go decision and Tender Management."}
                  </p>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          );
        })}
      </nav>
    </div>
  );
}
