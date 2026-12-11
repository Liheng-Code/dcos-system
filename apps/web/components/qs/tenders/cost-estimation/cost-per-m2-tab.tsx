"use client";

import { useCallback, useEffect, useState } from "react";
import { Ruler } from "lucide-react";
import { toast } from "sonner";
import { useQsPermissions } from "@/hooks/use-qs-permissions";
import { CostPerM2Footnote } from "@/components/qs/cost-per-m2-dashboard";
import {
  getTenderCostPerM2Summary, getTenderCostPerM2ByFloor,
  type TenderCostPerM2Summary, type FloorCostLine,
} from "@/lib/qs/tender-cost-service";
import { cn } from "@/lib/utils";
import { EmptyState, FigureStrip, Loading, PageBar, Panel, TABLE_HEAD } from "./summary-ui";

const money = (value: number) => new Intl.NumberFormat("en-US", {
  style: "currency", currency: "USD", minimumFractionDigits: 0, maximumFractionDigits: 0,
}).format(value);

const rate = (value: number | null) => value == null ? "—" : `$${value.toFixed(2)}/m²`;

function FloorRow({ line, isTotal }: { line: FloorCostLine; isTotal?: boolean }) {
  return (
    <tr className={cn(
      "border-b border-line-hairline last:border-0",
      isTotal && "border-t-2 border-line-strong font-semibold bg-surface-page",
      !isTotal && !line.gfa && line.directCost === 0 && "text-muted-foreground",
    )}>
      <td className="py-2 px-4 text-sm font-medium">{line.levelCode}</td>
      <td className="py-2 px-4 text-sm text-muted-foreground">{line.wbsName ?? "—"}</td>
      <td className="py-2 px-4 text-right text-sm tabular-nums">{line.gfa != null ? `${line.gfa.toLocaleString()} m²` : "—"}</td>
      <td className="py-2 px-4 text-right text-sm tabular-nums">{money(line.directCost)}</td>
      <td className="py-2 px-4 text-right text-sm tabular-nums">{money(line.prelimsCost)}</td>
      <td className="py-2 px-4 text-right text-sm tabular-nums font-medium">{money(line.totalCost)}</td>
      <td className="py-2 px-4 text-right text-sm tabular-nums font-semibold text-primary">{rate(line.costPerM2)}</td>
    </tr>
  );
}

export function CostPerM2Tab({ tenderId }: { tenderId: string }) {
  const { can, loaded } = useQsPermissions();
  const [summary, setSummary] = useState<TenderCostPerM2Summary | null>(null);
  const [floorData, setFloorData] = useState<{ floors: FloorCostLine[]; unallocated: FloorCostLine | null; blendedTotal: FloorCostLine } | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [s, f] = await Promise.all([
        getTenderCostPerM2Summary(tenderId),
        getTenderCostPerM2ByFloor(tenderId),
      ]);
      setSummary(s);
      setFloorData(f);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load Cost($/m2) data");
    }
    setLoading(false);
  }, [tenderId]);

  useEffect(() => { void load(); }, [load]);

  if (!loaded || loading) return <Loading />;

  if (!can("cost_per_m2", "view")) {
    return <EmptyState title="No access">You don&apos;t have permission to view Cost($/m²) figures for this tender.</EmptyState>;
  }

  if (!summary) return null;

  const hasFloors = floorData && floorData.floors.length > 0;

  return (
    <div className="space-y-4">
      <PageBar title="Cost per m²" note="Direct works plus preliminaries, divided by the gross floor area set on the WBS levels." />
      <FigureStrip figures={[
        {
          label: "Gross floor area",
          value: summary.gfaTotal != null ? `${summary.gfaTotal.toLocaleString()} m²` : "—",
          hint: summary.gfaTotal != null ? "from WBS levels" : "No GFA on the WBS levels yet",
          tone: summary.gfaTotal != null ? "default" : "warn",
        },
        { label: "Direct works", value: money(summary.directWorksTotal) },
        { label: "Preliminaries", value: money(summary.preliminariesTotal) },
        {
          label: "Blended $/m²",
          value: rate(summary.blendedRate),
          hint: `${money(summary.combinedTotal)} ÷ ${summary.gfaTotal?.toLocaleString() ?? "—"} m²`,
          main: true,
        },
      ]} />

      {hasFloors ? (
        <Panel title="By level" aside={`${floorData.floors.length} level${floorData.floors.length !== 1 ? "s" : ""}`} className="[&>div:last-child]:p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className={TABLE_HEAD}>
                <tr className="text-left">
                  <th className="px-4 py-2">Level</th>
                  <th className="px-4 py-2">Description</th>
                  <th className="px-4 py-2 text-right">GFA (m²)</th>
                  <th className="px-4 py-2 text-right">Direct Cost</th>
                  <th className="px-4 py-2 text-right">Prelims</th>
                  <th className="px-4 py-2 text-right">Total cost</th>
                  <th className="px-4 py-2 text-right">$/m²</th>
                </tr>
              </thead>
              <tbody>
                {floorData.floors.map((f) => (
                  <FloorRow key={f.levelCode} line={f} />
                ))}
                {floorData.unallocated && <FloorRow line={floorData.unallocated} />}
                <FloorRow line={floorData.blendedTotal} isTotal />
              </tbody>
            </table>
          </div>
        </Panel>
      ) : (
        <p className="flex items-start gap-2 text-xs text-muted-foreground">
          <Ruler className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          Tender-phase rate only: a single blended figure against total GFA. Tag BOQ items with floor levels and set WBS level GFA values to see the per-floor breakdown.
        </p>
      )}

      <p className="flex items-start gap-2 text-xs text-muted-foreground">
        <Ruler className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        GFA sourced from WBS level nodes. All WBS levels are listed. Prelims apportioned pro-rata by each floor&apos;s share of direct cost. Unallocated items (level &ldquo;All&rdquo;) shown separately.
      </p>

      <CostPerM2Footnote />
    </div>
  );
}
