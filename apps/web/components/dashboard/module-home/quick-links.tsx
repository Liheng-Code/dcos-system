"use client";

import Link from "next/link";
import { ArrowRight, type LucideIcon } from "lucide-react";

// Quick links on a module home page. Icons are monochrome: in the Design
// System icons never carry status or category colour.

export interface QuickLink {
  label: string;
  href: string;
  icon: LucideIcon;
  desc?: string;
  onClick?: () => void;
}

export function QuickLinks({ links, title = "Quick links" }: { links: QuickLink[]; title?: string }) {
  return (
    <section aria-label={title}>
      <p className="ds-eyebrow mb-2">{title}</p>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {links.map((l) => (
          <Link
            key={l.href + l.label}
            href={l.href}
            onClick={l.onClick}
            className="group flex items-center gap-3 rounded-lg border border-border bg-card px-3 py-2.5 transition-shadow duration-[90ms] hover:shadow-ds-2 focus-visible:outline-none focus-visible:shadow-ds-focus"
          >
            <l.icon aria-hidden className="size-4 shrink-0 text-text-muted" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-text-strong">{l.label}</span>
              {l.desc && <span className="block truncate text-xs text-muted-foreground">{l.desc}</span>}
            </span>
            <ArrowRight aria-hidden className="size-4 shrink-0 text-text-faint transition-colors group-hover:text-text-muted" />
          </Link>
        ))}
      </div>
    </section>
  );
}
