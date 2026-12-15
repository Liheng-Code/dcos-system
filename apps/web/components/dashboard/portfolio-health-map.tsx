"use client";

import { useMemo } from "react";
import {
  Cell,
  Pie,
  PieChart,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
  CartesianGrid,
} from "recharts";
import { ChartCard } from "@/components/dashboard/chart-card";
import { useProject } from "@/components/dashboard/project-context";
import { StatusPill, type DsStatus } from "@/components/ui/status-pill";
import type { HealthRow, PortfolioHealth } from "@/lib/portfolio-health-service";
import type { Rag } from "@/lib/portfolio-health";

// Project health map and health mix (doc 02-01-00-01, section 7, phase C1). Same data as the health table:
// one dot per current delivery project, schedule index (SPI) across, cost index (CPI) up. The amber limits
// from the Rules dialog split the plot into four areas. Dots are one size: contract values are in several
// currencies, so sizing by value would compare unlike amounts.

const RAG: Record<Rag, { label: string; pill: DsStatus; color: string; shape: "circle" | "triangle" | "diamond" }> = {
  green: { label: "On track", pill: "ontrack", color: "var(--status-ontrack-dot)", shape: "circle" },
  amber: { label: "At risk", pill: "atrisk", color: "var(--status-atrisk-dot)", shape: "triangle" },
  red: { label: "Critical", pill: "blocked", color: "var(--status-blocked-dot)", shape: "diamond" },
};
const ORDER: Rag[] = ["red", "amber", "green"];

const AXIS_TICK = { fontSize: 10, fill: "var(--text-muted)" };
const MIN = 0;
const MAX = 2;
const clamp = (v: number) => Math.min(MAX, Math.max(MIN, v));
const step = (v: number, up: boolean) => (up ? Math.ceil(v * 20) / 20 : Math.floor(v * 20) / 20);

interface Point {
  x: number;
  y: number;
  row: HealthRow;
}

function MapTooltip({ active, payload }: { active?: boolean; payload?: { payload?: Point }[] }) {
  const p = active ? payload?.[0]?.payload : undefined;
  if (!p) return null;
  const r = p.row;
  const rag = RAG[r.health.overall];
  return (
    <div className="max-w-[260px] rounded-md border border-border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md">
      <p className="font-medium">{r.name}</p>
      <p className="font-mono text-text-muted">{r.code}</p>
      <div className="mt-1.5 flex items-center gap-2">
        <StatusPill status={rag.pill} label={rag.label} size="sm" />
      </div>
      <dl className="mt-1.5 grid grid-cols-2 gap-x-3 font-mono">
        <dt className="text-text-muted">Schedule (SPI)</dt>
        <dd className="text-right">{r.spi!.toFixed(2)}</dd>
        <dt className="text-text-muted">Cost (CPI)</dt>
        <dd className="text-right">{r.cpi!.toFixed(2)}</dd>
        <dt className="text-text-muted">Progress</dt>
        <dd className="text-right">{Math.round(r.progress)}%</dd>
      </dl>
      {r.health.reasons.length > 0 && (
        <ul className="mt-1.5 list-disc pl-4 text-text-muted">
          {r.health.reasons.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ul>
      )}
      <p className="mt-1.5 text-text-muted">Click to open the project</p>
    </div>
  );
}

export function PortfolioHealthMap({
  data,
  error,
  className,
}: {
  data: PortfolioHealth | null;
  error: string | null;
  className?: string;
}) {
  const { setSelectedProjectId } = useProject();
  const rows = useMemo(() => data?.rows ?? [], [data]);
  const rated = rows.filter((r) => r.spi != null && r.cpi != null);
  const unrated = rows.filter((r) => r.spi == null || r.cpi == null);
  const s = data?.settings;

  const points = ORDER.map((rag) => ({
    rag,
    points: rated.filter((r) => r.health.overall === rag).map((r): Point => ({ x: clamp(r.spi!), y: clamp(r.cpi!), row: r })),
  }));

  // Axis range: always shows the limits and 1.00, widened to the data, in steps of 0.05.
  const xs = rated.map((r) => clamp(r.spi!));
  const ys = rated.map((r) => clamp(r.cpi!));
  const lo = step(Math.min(0.7, (s?.spi_red ?? 0.85) - 0.1, (s?.cpi_red ?? 0.85) - 0.1, ...xs.map((v) => v - 0.05), ...ys.map((v) => v - 0.05)), false);
  const hi = step(Math.max(1.2, ...xs.map((v) => v + 0.05), ...ys.map((v) => v + 0.05)), true);
  const domain: [number, number] = [Math.max(MIN, lo), Math.min(MAX, hi)];

  const open = (p?: Point) => p && setSelectedProjectId(p.row.id);

  return (
    <ChartCard
      className={className}
      title="Project health map"
      description="Each dot is a delivery project. Right is ahead of schedule, up is under budget. Hover for detail, click to open the project."
      loading={!data && !error}
      empty={!!data && rows.length === 0}
      emptyText="No current delivery projects"
    >
      {error ? (
        <p className="text-sm text-status-blocked-fg">{error}</p>
      ) : s ? (
        <div className="flex flex-col gap-4 md:flex-row">
          <div className="min-w-0 flex-1">
            {rated.length === 0 ? (
              <div className="flex h-[300px] items-center justify-center rounded-md border border-dashed border-border text-center text-xs text-text-muted">
                No project has both a schedule index and a cost index yet.
              </div>
            ) : (
              <>
              <ul className="mb-1 flex flex-wrap justify-end gap-x-4 gap-y-1 text-xs text-text-muted">
                {points.map(({ rag, points: pts }) => (
                  <li key={rag} className="inline-flex items-center gap-1.5">
                    <svg aria-hidden="true" width="10" height="10" viewBox="0 0 10 10">
                      {RAG[rag].shape === "circle" ? (
                        <circle cx="5" cy="5" r="4.5" fill={RAG[rag].color} />
                      ) : RAG[rag].shape === "triangle" ? (
                        <path d="M5 0.5 9.5 9.5 0.5 9.5Z" fill={RAG[rag].color} />
                      ) : (
                        <path d="M5 0 10 5 5 10 0 5Z" fill={RAG[rag].color} />
                      )}
                    </svg>
                    {RAG[rag].label} ({pts.length})
                  </li>
                ))}
              </ul>
              <div className="h-[300px]" role="img" aria-label={`Health map of ${rated.length} projects by schedule and cost index. The health table below lists the same figures.`}>
                <ResponsiveContainer width="100%" height="100%">
                  <ScatterChart margin={{ top: 8, right: 16, bottom: 20, left: 0 }}>
                    <CartesianGrid stroke="var(--line-hairline)" strokeDasharray="3 3" />
                    <ReferenceArea x1={domain[0]} x2={s.spi_amber} y1={domain[0]} y2={s.cpi_amber} fill="var(--status-blocked-bg)" fillOpacity={0.6} stroke="none"
                      label={{ value: "Late and over budget", position: "insideBottomLeft", fontSize: 10, fill: "var(--text-muted)" }} />
                    <ReferenceArea x1={domain[0]} x2={s.spi_amber} y1={s.cpi_amber} y2={domain[1]} fill="var(--status-atrisk-bg)" fillOpacity={0.4} stroke="none"
                      label={{ value: "Behind schedule", position: "insideTopLeft", fontSize: 10, fill: "var(--text-muted)" }} />
                    <ReferenceArea x1={s.spi_amber} x2={domain[1]} y1={domain[0]} y2={s.cpi_amber} fill="var(--status-atrisk-bg)" fillOpacity={0.4} stroke="none"
                      label={{ value: "Over budget", position: "insideBottomRight", fontSize: 10, fill: "var(--text-muted)" }} />
                    <ReferenceArea x1={s.spi_amber} x2={domain[1]} y1={s.cpi_amber} y2={domain[1]} fill="transparent" stroke="none"
                      label={{ value: "On track", position: "insideTopRight", fontSize: 10, fill: "var(--text-muted)" }} />
                    <ReferenceLine x={s.spi_amber} stroke="var(--line-strong)" strokeDasharray="4 3" />
                    <ReferenceLine y={s.cpi_amber} stroke="var(--line-strong)" strokeDasharray="4 3" />
                    <XAxis
                      type="number"
                      dataKey="x"
                      name="Schedule index (SPI)"
                      domain={domain}
                      allowDataOverflow
                      tick={AXIS_TICK}
                      tickLine={false}
                      axisLine={false}
                      tickFormatter={(v: number) => v.toFixed(2)}
                      label={{ value: "Schedule index (SPI)", position: "insideBottom", offset: -12, fontSize: 10, fill: "var(--text-muted)" }}
                    />
                    <YAxis
                      type="number"
                      dataKey="y"
                      name="Cost index (CPI)"
                      domain={domain}
                      allowDataOverflow
                      tick={AXIS_TICK}
                      tickLine={false}
                      axisLine={false}
                      width={64}
                      tickFormatter={(v: number) => v.toFixed(2)}
                      label={{ value: "Cost index (CPI)", angle: -90, position: "insideLeft", offset: 4, style: { textAnchor: "middle" }, fontSize: 10, fill: "var(--text-muted)" }}
                    />
                    <ZAxis range={[160, 160]} />
                    <Tooltip cursor={{ strokeDasharray: "3 3", stroke: "var(--line-strong)" }} content={<MapTooltip />} />
                    {points.map(({ rag, points: pts }) => (
                      <Scatter
                        key={rag}
                        name={`${RAG[rag].label} (${pts.length})`}
                        data={pts}
                        fill={RAG[rag].color}
                        stroke="var(--surface-card)"
                        strokeWidth={2}
                        shape={RAG[rag].shape}
                        className="cursor-pointer"
                        onClick={(e: unknown) => open((e as { payload?: Point })?.payload)}
                      />
                    ))}
                  </ScatterChart>
                </ResponsiveContainer>
              </div>
              </>
            )}
            <p className="mt-1 text-xs text-text-muted">
              Dashed lines are the amber limits (SPI {s.spi_amber.toFixed(2)}, CPI {s.cpi_amber.toFixed(2)}). The dot colour is the overall health, which also counts delayed
              tasks, HSE and approvals. Values beyond {MAX.toFixed(2)} sit on the edge.
            </p>
          </div>

          {unrated.length > 0 && (
            <div className="md:w-56 md:shrink-0">
              <p className="mb-1 text-xs font-medium uppercase tracking-wide text-text-muted">Not on the map ({unrated.length})</p>
              <p className="mb-2 text-xs text-text-muted">No schedule or cost index yet.</p>
              <ul className="flex max-h-[260px] flex-col gap-1 overflow-y-auto">
                {unrated.map((r) => (
                  <li key={r.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedProjectId(r.id)}
                      className="flex w-full items-center gap-2 rounded px-1.5 py-1 text-left hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm">{r.name}</span>
                        <span className="block font-mono text-[11px] text-text-muted">
                          {r.code} · {r.spi == null && r.cpi == null ? "no SPI or CPI" : r.spi == null ? "no SPI" : "no CPI"}
                        </span>
                      </span>
                      <StatusPill status={RAG[r.health.overall].pill} label={RAG[r.health.overall].label} size="sm" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      ) : null}
    </ChartCard>
  );
}

export function PortfolioHealthMix({ data, error, className }: { data: PortfolioHealth | null; error: string | null; className?: string }) {
  const rows = data?.rows ?? [];
  const counts = ORDER.map((rag) => ({ rag, count: rows.filter((r) => r.health.overall === rag).length }));
  const slices = counts.filter((c) => c.count > 0);

  return (
    <ChartCard
      className={className}
      title="Health mix"
      description="Overall health of current delivery projects"
      loading={!data && !error}
      empty={!!data && rows.length === 0}
      emptyText="No current delivery projects"
    >
      {error ? (
        <p className="text-sm text-status-blocked-fg">{error}</p>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-4">
          <div className="relative h-[180px] w-[180px]" role="img" aria-label={counts.map((c) => `${c.count} ${RAG[c.rag].label.toLowerCase()}`).join(", ")}>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={slices}
                  dataKey="count"
                  nameKey="rag"
                  innerRadius={58}
                  outerRadius={84}
                  paddingAngle={slices.length > 1 ? 2 : 0}
                  stroke="var(--surface-card)"
                  strokeWidth={2}
                  startAngle={90}
                  endAngle={-270}
                  isAnimationActive={false}
                >
                  {slices.map((c) => (
                    <Cell key={c.rag} fill={RAG[c.rag].color} />
                  ))}
                </Pie>
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <span className="font-mono text-3xl font-semibold">{rows.length}</span>
              <span className="text-xs text-text-muted">project{rows.length === 1 ? "" : "s"}</span>
            </div>
          </div>
          <ul className="flex w-full flex-col gap-1.5">
            {counts.map((c) => (
              <li key={c.rag} className="flex items-center justify-between text-sm">
                <StatusPill status={RAG[c.rag].pill} label={RAG[c.rag].label} size="sm" />
                <span className="font-mono">
                  {c.count}
                  <span className="ml-2 text-xs text-text-muted">{rows.length ? Math.round((c.count / rows.length) * 100) : 0}%</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </ChartCard>
  );
}
