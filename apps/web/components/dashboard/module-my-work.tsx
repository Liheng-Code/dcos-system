"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { HubLoading, useHubModules } from "@/components/dashboard/module-hub";
import { loadMyWork, type MyWorkItem, type MyWorkTone } from "@/lib/dashboard/my-work";
import type { ModuleManifest } from "@/lib/modules/types";

/**
 * "My work" hub view: modules sorted by what is waiting for the signed-in user.
 * Modules with nothing waiting stay listed underneath, so every module the
 * user may open is still one click away.
 */

const TONE: Record<MyWorkTone, { chip: string; dot: string }> = {
  blocked: { chip: "bg-status-blocked-bg text-status-blocked-fg", dot: "bg-status-blocked-dot" },
  atrisk: { chip: "bg-status-atrisk-bg text-status-atrisk-fg", dot: "bg-status-atrisk-dot" },
  live: { chip: "bg-status-live-bg text-status-live-fg", dot: "bg-status-live-dot" },
};
const URGENCY: MyWorkTone[] = ["blocked", "atrisk", "live"];

function score(items: MyWorkItem[]): number[] {
  return URGENCY.map((t) => items.filter((i) => i.tone === t).reduce((s, i) => s + i.count, 0));
}

export function ModuleMyWork() {
  const { loading: modulesLoading, modules, hrefFor } = useHubModules();
  const [items, setItems] = useState<MyWorkItem[] | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const refresh = () => {
    setRefreshing(true);
    loadMyWork()
      .then(setItems)
      .catch(() => setItems([]))
      .finally(() => setRefreshing(false));
  };

  useEffect(() => {
    let cancelled = false;
    loadMyWork()
      .then((r) => { if (!cancelled) setItems(r); })
      .catch(() => { if (!cancelled) setItems([]); });
    return () => { cancelled = true; };
  }, []);

  if (modulesLoading || items === null) return <HubLoading />;

  // Only modules the user may open; items for hidden modules are dropped.
  const visible = new Map(modules.map((m) => [m.key, m]));
  const byModule = new Map<string, MyWorkItem[]>();
  for (const item of items) {
    if (!visible.has(item.moduleKey)) continue;
    byModule.set(item.moduleKey, [...(byModule.get(item.moduleKey) ?? []), item]);
  }
  const waiting = [...byModule.entries()]
    .map(([key, list]) => ({ m: visible.get(key) as ModuleManifest, list, s: score(list) }))
    .sort((a, b) => b.s[0] - a.s[0] || b.s[1] - a.s[1] || b.s[2] - a.s[2]);
  const quiet = modules.filter((m) => !byModule.has(m.key));
  const total = waiting.reduce((sum, w) => sum + w.list.reduce((s, i) => s + i.count, 0), 0);

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="font-mono text-[11px] font-medium uppercase tracking-[0.09em] text-text-muted">Needs you</p>
          <p className="mt-1 text-sm text-text-body">
            {total > 0 ? (
              <>
                <span className="font-mono font-semibold text-text-strong">{total}</span> items across{" "}
                <span className="font-mono font-semibold text-text-strong">{waiting.length}</span>{" "}
                {waiting.length === 1 ? "module" : "modules"}
              </>
            ) : (
              "Nothing is waiting for you right now."
            )}
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={refresh} disabled={refreshing}>
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      {waiting.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {waiting.map(({ m, list }) => {
            const Icon = m.hub.icon;
            const sorted = [...list].sort((a, b) => URGENCY.indexOf(a.tone) - URGENCY.indexOf(b.tone));
            return (
              <li
                key={m.key}
                className="flex flex-col gap-3 rounded-lg border border-line-hairline bg-surface-card p-4 shadow-ds-1 md:flex-row md:items-center"
              >
                <div className="flex min-w-0 items-center gap-3 md:w-56 md:shrink-0">
                  <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-md ${m.hub.gradient}`}>
                    <Icon className="h-4 w-4 text-text-body" />
                  </span>
                  <span className="truncate font-display text-sm font-semibold text-text-strong">{m.hub.title}</span>
                </div>
                <div className="flex flex-1 flex-wrap gap-2">
                  {sorted.map((item) => (
                    <Link
                      key={item.label}
                      href={item.href}
                      title={item.roleQueue ? "Waiting for a decision your role can make" : "Assigned to you"}
                      className={`inline-flex items-center gap-1.5 rounded-sm px-2 py-1 text-xs font-medium transition-shadow duration-[90ms] hover:shadow-ds-1 focus-visible:outline-none focus-visible:shadow-ds-focus ${TONE[item.tone].chip}`}
                    >
                      <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-[1px] ${TONE[item.tone].dot}`} />
                      <span className="font-mono font-semibold">{item.count}</span>
                      {item.label}
                      {item.roleQueue && <span className="opacity-70">· your role</span>}
                    </Link>
                  ))}
                </div>
                <Link
                  href={hrefFor(m)}
                  className="inline-flex shrink-0 items-center gap-1.5 text-[13px] font-medium text-text-link hover:text-text-link-hover"
                >
                  Open module
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="flex items-center gap-3 rounded-lg border border-line-hairline bg-surface-card p-5 text-sm text-text-muted shadow-ds-1">
          <CheckCircle2 className="h-5 w-5 text-status-ontrack-dot" />
          You are all caught up. Open any module below.
        </div>
      )}

      {quiet.length > 0 && (
        <div>
          <p className="mb-2 font-mono text-[11px] font-medium uppercase tracking-[0.09em] text-text-muted">
            Nothing waiting
          </p>
          <div className="flex flex-wrap gap-2">
            {quiet.map((m) => {
              const Icon = m.hub.icon;
              return (
                <Link
                  key={m.key}
                  href={hrefFor(m)}
                  className="inline-flex items-center gap-2 rounded-md border border-line-hairline bg-surface-card px-3 py-2 text-[13px] text-text-body shadow-ds-1 transition-shadow duration-[90ms] hover:shadow-ds-2 focus-visible:outline-none focus-visible:shadow-ds-focus"
                >
                  <Icon className="h-4 w-4 text-text-muted" />
                  {m.hub.title}
                </Link>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
