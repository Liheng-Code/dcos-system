// Shared look for the Cost Estimation pages, so every page reads the same way:
// a bar with what the page shows and its actions, a strip of key figures, then the detail.
import type { ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

/** Table header: frozen at the top of its scroll box, set apart from the lines by a coloured rule. */
export const TABLE_HEAD = "sticky top-0 z-10 bg-surface-sunken text-[11px] uppercase tracking-wide text-muted-foreground "
  + "[&_th]:font-semibold [&_th]:shadow-[inset_0_-2px_0_var(--color-primary)]";

/** Money with cents, e.g. $1,234.50. */
export const money = (n: number | string | null | undefined) =>
  `$${Number(n ?? 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function PageBar({ title, note, children }: { title: string; note?: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-2">
      <div>
        <h2 className="text-base font-semibold">{title}</h2>
        {note && <p className="text-xs text-muted-foreground">{note}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

export type Tone = "default" | "good" | "warn";

export interface Figure {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  tone?: Tone;
  /** The answer of the page; shown a little stronger. */
  main?: boolean;
}

export function FigureStrip({ figures }: { figures: Figure[] }) {
  return (
    <div className="grid grid-cols-2 overflow-hidden rounded-lg border border-border bg-card sm:grid-cols-[repeat(auto-fit,minmax(10rem,1fr))]">
      {figures.map((f) => (
        <div key={f.label} className={cn("border-b border-r border-border px-4 py-3 -mb-px -mr-px", f.main && "bg-surface-sunken")}>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{f.label}</p>
          <p className={cn(
            "mt-0.5 text-xl font-semibold tabular-nums",
            f.tone === "good" && "text-status-ontrack-fg",
            f.tone === "warn" && "text-status-atrisk-fg",
          )}>
            {f.value}
          </p>
          {f.hint && <p className="mt-0.5 text-xs text-muted-foreground">{f.hint}</p>}
        </div>
      ))}
    </div>
  );
}

export function Panel({ title, aside, children, className }: { title: string; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("rounded-lg border border-border bg-card", className)}>
      <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-2.5">
        <h3 className="text-sm font-semibold">{title}</h3>
        {aside && <div className="text-xs text-muted-foreground">{aside}</div>}
      </div>
      <div className="p-4">{children}</div>
    </section>
  );
}

export function Loading() {
  return (
    <div className="flex items-center justify-center py-16">
      <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
    </div>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed border-border px-6 py-12 text-center text-sm text-muted-foreground">
      <p className="font-medium text-foreground">{title}</p>
      {children && <p className="mt-1">{children}</p>}
    </div>
  );
}
