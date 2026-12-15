"use client";

import { useMemo } from "react";
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChartCard } from "@/components/dashboard/chart-card";
import { Button } from "@/components/ui/button";
import { dataDatePeriod, scurveHealth, scurveRows, type ProjectScurveData } from "@/lib/project-scurve";

// Block B of the Overview cockpit (doc 02-01-00-02, phase O1): the project S-curve as % of budget, small and
// without controls. Same data as the S-Curve tab, which has the full chart, money view and warnings.

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const monthYear = (iso: string) => `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(2, 4)}`;
const TICK = { fontSize: 10, fill: "var(--text-muted)" };

const LINES = [
  { key: "pv", name: "Planned", color: "var(--chart-1)", width: 2 },
  { key: "ev", name: "Earned", color: "var(--chart-2)", width: 2 },
  { key: "ac", name: "Actual cost", color: "var(--chart-4)", width: 1.5, dash: "4 3" },
] as const;

export function OverviewScurveMini({ scurve, loading, className, onOpen }: { scurve: ProjectScurveData | null; loading: boolean; className?: string; onOpen: () => void }) {
  const rows = useMemo(() => (scurve ? scurveRows(scurve, "pct") : []), [scurve]);
  const marker = scurve ? dataDatePeriod(scurve) : null;
  const hasAny = rows.some((r) => r.pv > 0);
  const why = scurve && !hasAny ? scurveHealth(scurve)[0]?.message : null;

  return (
    <ChartCard
      className={className}
      title="Progress curve"
      description="Planned against earned work and actual cost, as % of budget"
      loading={loading}
      empty={!loading && !hasAny}
      emptyText={why ?? "No cost-loaded programme yet. Generate the programme from the BOQ, schedule it and set a baseline."}
      action={
        <Button variant="outline" size="sm" onClick={onOpen}>
          Open S-curve
        </Button>
      }
    >
      <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-text-muted">
        {LINES.map((l) => (
          <li key={l.key} className="inline-flex items-center gap-1.5">
            <svg aria-hidden="true" width="16" height="4"><line x1="0" y1="2" x2="16" y2="2" stroke={l.color} strokeWidth={2} strokeDasharray={"dash" in l ? l.dash : undefined} /></svg>
            {l.name}
          </li>
        ))}
      </ul>
      <div className="h-[220px]" role="img" aria-label="Project S-curve, planned, earned and actual cost as a percentage of budget. The S-Curve tab lists the figures.">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={rows} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="var(--line-hairline)" strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="period" tick={TICK} tickLine={false} axisLine={false} tickFormatter={(v) => monthYear(String(v))} minTickGap={24} />
            <YAxis tick={TICK} tickLine={false} axisLine={false} width={36} domain={[0, (max: number) => Math.max(100, Math.ceil(max / 10) * 10)]} tickFormatter={(v: number) => `${v}%`} />
            <Tooltip
              contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 8, fontSize: 12, color: "var(--popover-foreground)" }}
              labelFormatter={(v) => monthYear(String(v))}
              formatter={(v, name) => [v == null ? "-" : `${Math.round(Number(v))}%`, name]}
            />
            {marker && <ReferenceLine x={marker} stroke="var(--line-strong)" strokeDasharray="4 3" label={{ value: "Data date", position: "insideTopRight", fontSize: 10, fill: "var(--text-muted)" }} />}
            {LINES.map((l) => (
              <Line key={l.key} dataKey={l.key} name={l.name} stroke={l.color} strokeWidth={l.width} strokeDasharray={"dash" in l ? l.dash : undefined}
                dot={false} connectNulls={false} isAnimationActive={false} />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </ChartCard>
  );
}
