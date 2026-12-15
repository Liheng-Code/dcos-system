"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bar, BarChart, Cell, LabelList, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChartCard } from "@/components/dashboard/chart-card";
import type { DsStatus } from "@/components/ui/status-pill";
import { STAGE_PATH } from "@/lib/qs/tender-lifecycle";
import type { PortfolioSummary } from "@/lib/portfolio-summary-service";

// Company process and delivery status as charts (doc 02-01-00-01, section 7, phase C2). Same data as the
// cards they replace (portfolio_summary). Every bar and segment opens the filtered project list behind it.

// `pill` is the app-wide status vocabulary (lists, tables). `color` is the chart colour: the "live" orange of Active
// is too close to the On hold red to tell apart in a chart (normal-vision ΔE 3.6), so charts draw Active in blue and
// Completed in green. Chart legends use a matching swatch plus the word, never the pill.
export const STATUS_ORDER: { status: string; label: string; pill: DsStatus; color: string }[] = [
  { status: "pending_approval", label: "Pending approval", pill: "atrisk", color: "var(--status-atrisk-dot)" },
  { status: "active", label: "Active", pill: "live", color: "var(--status-complete-dot)" },
  { status: "on_hold", label: "On hold", pill: "blocked", color: "var(--status-blocked-dot)" },
  { status: "completed", label: "Completed", pill: "complete", color: "var(--status-ontrack-dot)" },
  { status: "archived", label: "Archived", pill: "draft", color: "var(--status-draft-line)" },
  { status: "draft", label: "Draft", pill: "draft", color: "var(--status-draft-line)" },
];

function Swatch({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-sm">
      <span aria-hidden="true" className="size-2.5 shrink-0 rounded-[2px]" style={{ background: color }} />
      {label}
    </span>
  );
}
const DELIVERY_FLOW = ["pending_approval", "active", "on_hold", "completed", "archived"];
const BY_STATUS = Object.fromEntries(STATUS_ORDER.map((s) => [s.status, s]));

const money = (v: number, currency: string) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency, notation: "compact", maximumFractionDigits: 1 }).format(v);

const AXIS_TICK = { fontSize: 11, fill: "var(--text-muted)" };

interface Stage {
  key: string;
  label: string;
  count: number;
  value: string | null;
  href: string;
}

function tenderStages(d: PortfolioSummary): Stage[] {
  const pipe = new Map(d.pipeline.map((p) => [p.stage, p]));
  const staged = d.pipeline.reduce((n, p) => n + p.count, 0);
  const out: Stage[] = [];
  const noStage = d.kpis.tender - staged;
  if (noStage > 0) out.push({ key: "none", label: "No stage yet", count: noStage, value: null, href: "/dashboard/projects?view=pipeline" });
  for (const s of STAGE_PATH) {
    const p = pipe.get(s.stage);
    out.push({
      key: s.stage,
      label: s.label,
      count: p?.count ?? 0,
      value: p?.value ? money(p.value, p.currency ?? "USD") : null,
      href: `/dashboard/projects?view=pipeline&status=${s.stage}`,
    });
  }
  return out;
}

function StageTooltip({ active, payload }: { active?: boolean; payload?: { payload?: Stage }[] }) {
  const s = active ? payload?.[0]?.payload : undefined;
  if (!s) return null;
  return (
    <div className="rounded-md border border-border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md">
      <p className="font-medium">{s.label}</p>
      <p className="font-mono">
        {s.count} project{s.count === 1 ? "" : "s"}
        {s.value && <span className="text-text-muted"> · bid {s.value}</span>}
      </p>
      <p className="mt-1 text-text-muted">Click to open the list</p>
    </div>
  );
}

function DeliveryBar({ d }: { d: PortfolioSummary }) {
  const mix = new Map(d.status_mix.map((m) => [m.status, m.count]));
  const parts = DELIVERY_FLOW.map((s) => ({ ...BY_STATUS[s], count: mix.get(s) ?? 0 }));
  const total = parts.reduce((n, p) => n + p.count, 0);
  return (
    <div>
      {total === 0 ? (
        <div className="flex h-8 items-center justify-center rounded-md border border-dashed border-border text-xs text-text-muted">No delivery projects yet</div>
      ) : (
        <div className="flex h-8 w-full gap-0.5 overflow-hidden rounded-md" role="img" aria-label={parts.map((p) => `${p.count} ${p.label.toLowerCase()}`).join(", ")}>
          {parts
            .filter((p) => p.count > 0)
            .map((p) => (
              <Link
                key={p.status}
                href={`/dashboard/projects?view=live&status=${p.status}`}
                title={`${p.label}: ${p.count}`}
                aria-label={`${p.label}: ${p.count}`}
                className="block min-w-2 transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                style={{ flexGrow: p.count, flexBasis: 0, background: p.color }}
              />
            ))}
        </div>
      )}
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-2">
        {parts.map((p) => (
          <li key={p.status}>
            <Link href={`/dashboard/projects?view=live&status=${p.status}`} className="flex items-center gap-1.5 text-sm hover:underline">
              <Swatch color={p.color} label={p.label} />
              <span className="font-mono">{p.count}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function CompanyProcessChart({ data }: { data: PortfolioSummary | null }) {
  const router = useRouter();
  const stages = data ? tenderStages(data) : [];
  const k = data?.kpis;
  const closed = k ? k.won + k.lost : 0;
  const winRate = k && closed > 0 ? Math.round((k.won / closed) * 100) : null;

  return (
    <ChartCard title="Company process" description="From first opportunity to closed project. Click a bar to open its projects." loading={!data}>
      {data && (
        <div className="grid gap-6 xl:grid-cols-2">
          <div className="min-w-0">
            <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
              <p className="text-xs font-medium uppercase tracking-wide text-text-muted">Tender pipeline</p>
              <p className="font-mono text-xs text-text-muted">
                Win rate {winRate === null ? "-" : `${winRate}%`} ({k!.won} won, {k!.lost} lost)
              </p>
            </div>
            <div style={{ height: stages.length * 30 + 8 }} role="img" aria-label={stages.map((s) => `${s.label} ${s.count}`).join(", ")}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stages} layout="vertical" margin={{ top: 0, right: 32, bottom: 0, left: 0 }} barCategoryGap={6}>
                  <XAxis type="number" hide allowDecimals={false} domain={[0, (max: number) => Math.max(1, max)]} />
                  <YAxis type="category" dataKey="label" width={118} tick={AXIS_TICK} tickLine={false} axisLine={false} interval={0} />
                  <Tooltip cursor={{ fill: "var(--muted)", opacity: 0.4 }} content={<StageTooltip />} allowEscapeViewBox={{ x: false, y: true }} />
                  <Bar
                    dataKey="count"
                    fill="var(--chart-1)"
                    radius={[0, 4, 4, 0]}
                    minPointSize={2}
                    isAnimationActive={false}
                    className="cursor-pointer"
                    onClick={(e: unknown) => {
                      const s = (e as { payload?: Stage })?.payload;
                      if (s) router.push(s.href);
                    }}
                  >
                    <LabelList dataKey="count" position="right" style={{ fontSize: 11, fill: "var(--text-body)", fontFamily: "var(--font-mono)" }} />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
            {/* keyboard and screen-reader route to the same lists */}
            <ul className="sr-only">
              {stages.map((s) => (
                <li key={s.key}>
                  <Link href={s.href}>
                    {s.label}: {s.count}
                    {s.value ? `, bid ${s.value}` : ""}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <div className="min-w-0">
            <p className="mb-2 text-xs font-medium uppercase tracking-wide text-text-muted">Delivery</p>
            <DeliveryBar d={data} />
          </div>
        </div>
      )}
    </ChartCard>
  );
}

export function DeliveryStatusDonut({ data }: { data: PortfolioSummary | null }) {
  const counts = STATUS_ORDER.map((s) => ({ ...s, count: data?.status_mix.find((m) => m.status === s.status)?.count ?? 0 }));
  const total = counts.reduce((n, c) => n + c.count, 0);
  const slices = counts.filter((c) => c.count > 0);

  return (
    <ChartCard title="Delivery status" description="Awarded and internal projects" loading={!data} empty={!!data && total === 0} emptyText="No delivery projects yet">
      <div className="flex flex-1 flex-col items-center justify-center gap-4">
        <div className="relative h-[180px] w-[180px]" role="img" aria-label={slices.map((c) => `${c.count} ${c.label.toLowerCase()}`).join(", ")}>
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={slices}
                dataKey="count"
                nameKey="label"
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
                  <Cell key={c.status} fill={c.color} />
                ))}
              </Pie>
            </PieChart>
          </ResponsiveContainer>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
            <span className="font-mono text-3xl font-semibold">{total}</span>
            <span className="text-xs text-text-muted">project{total === 1 ? "" : "s"}</span>
          </div>
        </div>
        <ul className="flex w-full flex-col gap-1.5">
          {slices.map((c) => (
            <li key={c.status}>
              <Link href={`/dashboard/projects?view=live&status=${c.status}`} className="flex items-center justify-between text-sm hover:underline">
                <Swatch color={c.color} label={c.label} />
                <span className="font-mono">
                  {c.count}
                  <span className="ml-2 text-xs text-text-muted">{Math.round((c.count / total) * 100)}%</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </ChartCard>
  );
}
