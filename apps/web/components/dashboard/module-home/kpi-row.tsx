"use client";

import type { ReactNode } from "react";
import { Skeleton } from "@/components/ui/skeleton";

// The key-numbers row on a module home page. Children are <KPICard>s
// (components/ui/kpi-card.tsx); never hand-made count cards.

export function KpiRow({
  loading,
  placeholders = 4,
  children,
}: {
  loading?: boolean;
  /** How many skeleton tiles to show while loading. */
  placeholders?: number;
  children?: ReactNode;
}) {
  return (
    <div className="grid grid-cols-2 gap-4 md:grid-cols-4 xl:grid-cols-5">
      {loading
        ? Array.from({ length: placeholders }, (_, i) => <Skeleton key={i} className="h-[104px] rounded-lg" />)
        : children}
    </div>
  );
}
