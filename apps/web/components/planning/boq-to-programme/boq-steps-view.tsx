"use client";

// Planning › BOQ to Programme: the project's four steps from BOQ to programme with their live status
// (lib/planning/boq-programme/boq-steps.ts). Each step opens the existing page where the work is done.

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowRight, CheckCircle2, Circle, Clock, Loader2, RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";
import { createClient } from "@/lib/supabase/client";
import { useProject } from "@/components/dashboard/project-context";
import { Button } from "@/components/ui/button";
import { nextStep, type StepStatus } from "@/lib/planning/readiness/programme-readiness";
import { loadBoqSteps } from "@/lib/planning/boq-programme/boq-steps-service";
import { defaultReadinessSource } from "@/lib/planning/boq-programme/readiness-view";
import type { BoqStep } from "@/lib/planning/boq-programme/boq-steps";

const STATUS: Record<StepStatus, { icon: typeof Circle; cls: string; label: string }> = {
  done: { icon: CheckCircle2, cls: "text-status-complete-fg", label: "Done" },
  attention: { icon: AlertTriangle, cls: "text-status-atrisk-fg", label: "Needs work" },
  waiting: { icon: Clock, cls: "text-status-live-fg", label: "In progress" },
  todo: { icon: Circle, cls: "text-muted-foreground", label: "Not started" },
};

const CIRCLED = ["①", "②", "③", "④"];

export function BoqStepsView() {
  const { selectedProjectId: projectId, selectedProject } = useProject();
  const db = useMemo(() => createClient(), []);
  const source = defaultReadinessSource(selectedProject?.project_status);
  const [loaded, setLoaded] = useState<{ key: string; steps: BoqStep[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const key = `${projectId}:${source}:${tick}`;

  useEffect(() => {
    if (!projectId) return;
    let live = true;
    loadBoqSteps(db, projectId, source)
      .then((steps) => { if (live) { setLoaded({ key, steps }); setError(null); } })
      .catch((e) => { if (live) setError(e instanceof Error ? e.message : String(e)); });
    return () => { live = false; };
  }, [db, projectId, source, key]);

  if (!projectId) return <p className="py-16 text-center text-sm text-muted-foreground">Select a project to see its BOQ to programme steps.</p>;
  if (error) return <p className="rounded-lg border border-border p-4 text-sm text-muted-foreground">The steps could not be loaded: {error}</p>;
  const steps = loaded?.key === key ? loaded.steps : null;
  if (!steps) return <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>;

  const next = nextStep(steps);
  const done = steps.filter((s) => s.status === "done").length;

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <p className="min-w-0 flex-1 text-sm text-muted-foreground">
          Turn this project&apos;s {source} BOQ into a programme in four steps. Steps can be done in any order; each opens the page where the work is done.
        </p>
        <span className="font-mono text-sm font-semibold tabular-nums">{done} of {steps.length} done</span>
        <Button size="sm" variant="ghost" onClick={() => setTick((t) => t + 1)} aria-label="Refresh"><RefreshCw className="h-4 w-4" /></Button>
      </div>

      <ol className="space-y-3">
        {steps.map((s) => {
          const st = STATUS[s.status];
          const isNext = next?.key === s.key;
          return (
            <li
              key={s.key}
              className={cn(
                "flex flex-wrap items-center gap-4 rounded-lg border bg-card px-4 py-3 shadow-ds-1",
                isNext ? "border-action-primary" : "border-border",
              )}
            >
              <span aria-hidden className="w-6 shrink-0 text-center font-display text-xl text-text-muted">{CIRCLED[s.n - 1]}</span>
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-text-strong">
                  {s.title}
                  <span className={cn("inline-flex items-center gap-1 text-xs font-medium", st.cls)}>
                    <st.icon aria-hidden className="h-3.5 w-3.5" /> {st.label}
                  </span>
                  {isNext && <span className="rounded-sm bg-action-primary px-1.5 py-0.5 text-[10px] font-semibold text-primary-foreground">Next</span>}
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">{s.detail}</p>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                {s.links.map((l) => (
                  <Button key={l.href} size="sm" variant="ghost" render={<Link href={l.href} />}>{l.label}</Button>
                ))}
                <Button size="sm" variant={isNext ? "default" : "outline"} render={<Link href={s.href} />}>
                  {s.action} <ArrowRight className="ml-1 h-3.5 w-3.5" />
                </Button>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
