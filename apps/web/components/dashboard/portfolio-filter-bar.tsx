"use client";

import { useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getPortfolioSummary } from "@/lib/portfolio-summary-service";
import { filtersKey, parsePortfolioFilters, portfolioFilterQuery, type PortfolioFilters } from "@/lib/portfolio-filters";

// Filters of the All Projects dashboard. The state is the URL (?type=&manager=), so a filtered view can be
// bookmarked or sent to someone. Read it with usePortfolioFilters(); the bar below writes it.

export function usePortfolioFilters(): { filters: PortfolioFilters; key: string } {
  const params = useSearchParams();
  const type = params.get("type");
  const manager = params.get("manager");
  return useMemo(() => {
    const filters = parsePortfolioFilters(new URLSearchParams({ ...(type ? { type } : {}), ...(manager ? { manager } : {}) }));
    return { filters, key: filtersKey(filters) };
  }, [type, manager]);
}

const TYPE_LABEL: Record<string, string> = { tender: "Tenders", awarded: "Awarded", internal: "Internal" };

const selectCls =
  "h-8 rounded-md border border-line-strong bg-surface-card px-2 text-sm text-text-body focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function PortfolioFilterBar() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const { filters } = usePortfolioFilters();
  const [managers, setManagers] = useState<{ id: string; name: string | null; projects: number }[]>([]);

  useEffect(() => {
    let alive = true;
    // unfiltered on purpose: the list must not shrink to the manager already chosen
    getPortfolioSummary()
      .then((d) => alive && setManagers(d.managers))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  function apply(next: PortfolioFilters) {
    const q = portfolioFilterQuery(new URLSearchParams(params.toString()), next);
    router.replace(q ? `${pathname}?${q}` : pathname, { scroll: false });
  }

  const active = !!(filters.type || filters.manager);
  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filters">
      <label className="flex items-center gap-1.5 text-xs text-text-muted">
        Type
        <select
          className={selectCls}
          value={filters.type ?? ""}
          onChange={(e) => apply({ ...filters, type: (e.target.value || null) as PortfolioFilters["type"] })}
        >
          <option value="">All</option>
          {Object.entries(TYPE_LABEL).map(([v, l]) => (
            <option key={v} value={v}>{l}</option>
          ))}
        </select>
      </label>
      <label className="flex items-center gap-1.5 text-xs text-text-muted">
        Manager
        <select className={selectCls} value={filters.manager ?? ""} onChange={(e) => apply({ ...filters, manager: e.target.value || null })}>
          <option value="">All</option>
          {managers.map((m) => (
            <option key={m.id} value={m.id}>{m.name ?? "Unnamed"} ({m.projects})</option>
          ))}
        </select>
      </label>
      {active && (
        <Button variant="ghost" size="sm" onClick={() => apply({ type: null, manager: null })}>
          <X aria-hidden="true" /> Clear filters
        </Button>
      )}
      {filters.type === "tender" && (
        <span className="text-xs text-text-muted">Health, attention and money cover delivery projects only, so they are empty for tenders.</span>
      )}
    </div>
  );
}
