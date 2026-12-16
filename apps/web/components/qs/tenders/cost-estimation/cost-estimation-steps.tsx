"use client";

import { useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

export interface StepPart {
  key: string;
  label: string;
  hint?: string;
  /** Rows in this part; shown as a small count when known. */
  count?: number;
}

export interface StepDef {
  key: string;
  label: string;
  /** A step made of several pages: hovering it lists them (like Planning's Look-ahead tab). */
  parts?: StepPart[];
}

interface Props {
  steps: StepDef[];
  activeStep: string;
  /** The part showing in the active step. */
  activePart?: string;
  onStep: (step: string) => void;
  onPart: (step: string, part: string) => void;
  /** A step's menu opened (e.g. to refresh its counts). */
  onOpen?: (step: string) => void;
}

/** The Cost Estimation steps. A step with parts opens a menu on hover or focus; picking a part shows only that part. */
export function CostEstimationSteps({ steps, activeStep, activePart, onStep, onPart, onOpen }: Props) {
  const [open, setOpen] = useState<string | null>(null);

  function show(step: StepDef) {
    if (!step.parts?.length || open === step.key) return;
    setOpen(step.key);
    onOpen?.(step.key);
  }

  return (
    <div role="tablist" aria-label="Cost Estimation steps" className="flex rounded-lg border border-border bg-muted/40 p-0.5">
      {steps.map((s, i) => {
        const active = activeStep === s.key;
        const part = active ? s.parts?.find((p) => p.key === activePart) : undefined;
        const isOpen = open === s.key;
        return (
          <div
            key={s.key}
            className="relative"
            onMouseEnter={() => show(s)}
            onMouseLeave={() => setOpen(null)}
            onFocus={() => show(s)}
            onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOpen(null); }}
            onKeyDown={(e) => { if (e.key === "Escape") setOpen(null); }}
          >
            <button
              type="button"
              role="tab"
              aria-selected={active}
              aria-haspopup={s.parts?.length ? "menu" : undefined}
              aria-expanded={s.parts?.length ? isOpen : undefined}
              onClick={() => { setOpen(null); onStep(s.key); }}
              className={cn(
                "flex items-center gap-1.5 rounded-md px-3.5 py-1 text-sm font-medium transition-colors",
                active ? "bg-background text-foreground shadow-ds-1" : "text-muted-foreground hover:text-foreground",
              )}
            >
              <span className={cn("text-xs tabular-nums", active ? "text-primary" : "text-muted-foreground/70")}>{i + 1}</span>
              {s.label}
              {part && <span className="font-normal text-muted-foreground">· {part.label}</span>}
              {!!s.parts?.length && <ChevronDown className={cn("h-3.5 w-3.5 transition-transform duration-200", isOpen && "rotate-180")} />}
            </button>
            {isOpen && s.parts && (
              <div className="absolute right-0 top-full z-50 pt-1">
                <div role="menu" aria-label={s.label} className="w-64 overflow-hidden rounded-lg border border-border bg-card p-1 shadow-ds-3">
                  {s.parts.map((p) => {
                    const current = active && p.key === activePart;
                    return (
                      <button
                        key={p.key}
                        type="button"
                        role="menuitem"
                        onClick={() => { setOpen(null); onPart(s.key, p.key); }}
                        className={cn(
                          "flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-xs font-medium transition-colors",
                          current ? "bg-accent text-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
                        )}
                      >
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span>{p.label}</span>
                          {p.hint && <span className="truncate text-[11px] font-normal text-muted-foreground">{p.hint}</span>}
                        </span>
                        {p.count !== undefined && (
                          <span className="rounded-full bg-muted px-1.5 text-[11px] tabular-nums text-muted-foreground">{p.count}</span>
                        )}
                        {current && <Check className="h-4 w-4 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
