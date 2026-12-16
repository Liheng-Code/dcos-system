"use client";

import { Suspense, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { useModuleSettings } from "@/contexts/module-settings-context";
import type { ModuleNavGroup, ModuleNavTabItem } from "@/lib/module-nav";

function isItemActive(pathname: string, searchParams: URLSearchParams, href: string): boolean {
  const [hrefPath, hrefQuery] = href.split("?");
  const hrefParams = new URLSearchParams(hrefQuery);
  return hrefQuery
    ? pathname === hrefPath &&
      Array.from(hrefParams.entries()).every(([key, value]) => searchParams.get(key) === value)
    : pathname === hrefPath || pathname.startsWith(hrefPath + "/");
}

/**
 * The single most-specific href across every top-level item (and its
 * children) that matches the current location — never more than one. Plain
 * `isItemActive` alone lets a group's index item (its href is always a
 * prefix of every sibling route, e.g. "Dashboard" → `/dashboard/planning`)
 * stay "active" on every other tab too; picking the longest matching href
 * per group resolves the tie in favor of the more specific route.
 */
function bestActiveHref(pathname: string, searchParams: URLSearchParams, items: ModuleNavTabItem[]): string | null {
  const candidates = items.flatMap(item => [item.href, ...(item.children ?? []).map(c => c.href)]);
  let bestHref: string | null = null;
  let bestScore = -1;
  for (const href of candidates) {
    if (!isItemActive(pathname, searchParams, href)) continue;
    const [hrefPath] = href.split("?");
    // A query-qualified child href pins one exact sub-view, so prefer it over
    // a same-length plain path (there's no real length tie among query hrefs
    // themselves, since only one `sub=` value can match at a time).
    const score = hrefPath.length + (href.includes("?") ? 0.5 : 0);
    if (score > bestScore) {
      bestScore = score;
      bestHref = href;
    }
  }
  return bestHref;
}

/** card: pill tabs in a boxed bar (default). flat: underlined text tabs on a rule, for pages whose own header
 *  carries more navigation, so the module bar doesn't read as one more panel. */
export type ModuleHeaderTabsVariant = "card" | "flat";

function tabClass(variant: ModuleHeaderTabsVariant, isActive: boolean) {
  if (variant === "flat") {
    return cn(
      "-mb-px border-b-2 px-3 py-2 text-sm font-medium transition-colors",
      isActive ? "border-primary font-semibold text-primary" : "border-transparent text-muted-foreground hover:text-foreground",
    );
  }
  return cn(
    "rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
    isActive
      ? "bg-primary/10 text-primary font-semibold shadow-ds-1 ring-1 ring-primary/15"
      : "bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground",
  );
}

function ModuleHeaderTab({ item, isActive, pathname, searchParams, variant }: {
  item: ModuleNavTabItem;
  isActive: boolean;
  pathname: string;
  searchParams: URLSearchParams;
  variant: ModuleHeaderTabsVariant;
}) {
  const [open, setOpen] = useState(false);

  if (!item.children?.length) {
    return (
      <Link href={item.href} className={tabClass(variant, isActive)}>
        {item.label}
      </Link>
    );
  }

  // The most specific child wins. A child that is the tab's own index page only counts on that
  // exact page, or it would also claim every sibling route and detail page under it.
  const activeChild = item.children
    .filter(child => isItemActive(pathname, searchParams, child.href) && (child.href !== item.href || pathname === child.href))
    .sort((a, b) => b.href.length - a.href.length)[0];
  const displayLabel = activeChild?.label ?? item.label;

  return (
    <div className="relative" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      <Link
        href={item.href}
        className={cn(tabClass(variant, isActive), "inline-flex items-center gap-1")}
      >
        {displayLabel}
        <ChevronDown className={cn("h-3.5 w-3.5 transition-transform duration-200", open && "rotate-180")} />
      </Link>
      {open && (
        <div className="absolute left-0 top-full z-50 pt-1">
          <div className="w-56 overflow-hidden rounded-lg border border-border bg-card p-1 shadow-ds-3">
            {item.children.map(child => {
              const childActive = child === activeChild;
              return (
                <Link
                  key={child.href}
                  href={child.href}
                  onClick={() => setOpen(false)}
                  className={cn(
                    "flex items-center gap-1.5 rounded-md px-3 py-2 text-xs font-medium transition-colors",
                    childActive
                      ? "bg-accent text-foreground"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  {child.label}
                  {childActive && <Check className="ml-auto h-4 w-4" />}
                </Link>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

function ModuleHeaderTabsInner({ activeGroup, variant }: { activeGroup: ModuleNavGroup; variant: ModuleHeaderTabsVariant }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { isNavItemActive } = useModuleSettings();
  const bestHref = bestActiveHref(pathname, searchParams, activeGroup.items);

  return (
    <div className={variant === "flat"
      ? "flex flex-wrap items-end gap-1 border-b border-border shrink-0"
      : "flex flex-wrap items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-2 shadow-ds-1 shrink-0"}>
      {activeGroup.items.map(item => {
        if (item.hidden || !isNavItemActive(item.href)) return null;
        const isActive = item.href === bestHref || (item.children?.some(c => c.href === bestHref) ?? false);
        return (
          <ModuleHeaderTab
            key={item.href}
            item={item}
            isActive={isActive}
            pathname={pathname}
            searchParams={searchParams}
            variant={variant}
          />
        );
      })}
    </div>
  );
}

// Renders a horizontal tab bar for the active module group. Pass the group
// resolved by the calling layout (e.g. getActiveProcurementGroup(pathname)).
export function ModuleHeaderTabs({ activeGroup, variant = "card" }: { activeGroup: ModuleNavGroup | null; variant?: ModuleHeaderTabsVariant }) {
  if (!activeGroup) return null;
  return (
    <Suspense fallback={null}>
      <ModuleHeaderTabsInner activeGroup={activeGroup} variant={variant} />
    </Suspense>
  );
}
