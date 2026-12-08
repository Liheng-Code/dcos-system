"use client";

import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

// One layout for every module's home page (Design System rules doc 00-25, §7):
//   header → key numbers → Needs attention + Recent activity → quick links → extras.
// Each slot is optional, so a module only fills what it has. Slots draw their own
// loading state, so the frame appears at once and the numbers fill in after.

interface ModuleHomeProps {
  title: string;
  description?: string;
  icon: LucideIcon;
  /** Buttons at the right of the header (e.g. "New PR"). */
  actions?: ReactNode;
  /** A <KpiRow>. */
  kpis?: ReactNode;
  /** An <AttentionList>. */
  attention?: ReactNode;
  /** An <ActivityList>. */
  activity?: ReactNode;
  /** A <QuickLinks>. */
  quickLinks?: ReactNode;
  /** Shown instead of the body slots, e.g. "Select a project". */
  notice?: ReactNode;
  /** Module-specific sections below the standard ones. */
  children?: ReactNode;
}

export function ModuleHome({
  title,
  description,
  icon: Icon,
  actions,
  kpis,
  attention,
  activity,
  quickLinks,
  notice,
  children,
}: ModuleHomeProps) {
  const twoUp = attention && activity;
  return (
    <div className="flex h-full flex-col">
      <ModuleHomeHeader title={title} description={description} icon={Icon} actions={actions} />

      <div className="flex-1 overflow-y-auto p-6">
        {notice ? (
          <div className="flex items-center justify-center py-20 text-sm text-text-faint">{notice}</div>
        ) : (
          <div className="space-y-6">
            {kpis}
            {(attention || activity) && (
              <div className={cn("grid grid-cols-1 gap-4", twoUp && "lg:grid-cols-2")}>
                {attention}
                {activity}
              </div>
            )}
            {quickLinks}
            {children}
          </div>
        )}
      </div>
    </div>
  );
}

export function ModuleHomeHeader({
  title,
  description,
  icon: Icon,
  actions,
  below,
}: {
  title: string;
  description?: string;
  icon: LucideIcon;
  actions?: ReactNode;
  /** Extra row under the title, e.g. a back button. */
  below?: ReactNode;
}) {
  return (
    <header className="shrink-0 border-b border-border px-6 py-4">
      <div className="flex items-center gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border bg-surface-sunken">
          <Icon aria-hidden className="h-[18px] w-[18px] text-text-muted" />
        </div>
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-xl font-semibold tracking-tight text-text-strong">{title}</h1>
          {description && <p className="truncate text-sm text-muted-foreground">{description}</p>}
        </div>
        {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
      </div>
      {below && <div className="mt-3">{below}</div>}
    </header>
  );
}

/** A titled card used by the attention and activity panels. */
export function ModuleHomePanel({
  title,
  icon: Icon,
  action,
  children,
}: {
  title: string;
  icon?: LucideIcon;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col rounded-lg border border-border bg-card shadow-ds-1">
      <div className="flex items-center gap-2 border-b border-border px-4 py-2.5">
        {Icon && <Icon aria-hidden className="size-3.5 text-text-muted" />}
        <h2 className="ds-eyebrow flex-1">{title}</h2>
        {action}
      </div>
      <div className="flex-1 p-2">{children}</div>
    </section>
  );
}
