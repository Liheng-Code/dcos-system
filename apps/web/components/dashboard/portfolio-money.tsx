"use client";

import { useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChartCard } from "@/components/dashboard/chart-card";
import { cn } from "@/lib/utils";
import type { PortfolioFilters } from "@/lib/portfolio-filters";
import { getPortfolioMoney, moneyCompact, type PortfolioMoney } from "@/lib/portfolio-money-service";

// Money (doc 02-01-00-01, phase 4): contract value, certified, paid and cost booked per currency, with six
// months of payments received against cost booked. Renders nothing for people without QS claims access.

export function PortfolioMoneyCard({ filters }: { filters: PortfolioFilters }) {
  const [data, setData] = useState<PortfolioMoney | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cur, setCur] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    getPortfolioMoney(6, filters)
      .then((d) => alive && setData(d))
      .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : "Could not load the money summary"));
    return () => {
      alive = false;
    };
  }, [filters]);

  if (data && !data.allowed) return null;

  const c = data?.by_currency.find((x) => x.currency === cur) ?? data?.by_currency[0];
  const tiles = c
    ? [
        { label: "Contract value", v: c.contract_value },
        { label: "Certified", v: c.certified },
        { label: "Paid", v: c.paid },
        { label: "Certified, unpaid", v: c.certified - c.paid },
        { label: "Cost booked", v: c.cost_booked },
        { label: "Committed (POs)", v: c.committed },
      ]
    : [];

  return (
    <ChartCard
      title="Money"
      description={c ? `${c.projects} current project${c.projects === 1 ? "" : "s"} in ${c.currency}. Currencies are never added together.` : "Contract value, certified payments and cost"}
      loading={!data && !error}
      empty={!!data && data.by_currency.length === 0}
      emptyText="No figures yet"
      action={
        data && data.by_currency.length > 1 ? (
          <div role="group" aria-label="Currency" className="inline-flex rounded-md border border-border bg-muted/50 p-0.5">
            {data.by_currency.map((x) => (
              <button
                key={x.currency}
                type="button"
                aria-pressed={x.currency === c?.currency}
                onClick={() => setCur(x.currency)}
                className={cn(
                  "rounded px-2 py-1 font-mono text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  x.currency === c?.currency ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {x.currency}
              </button>
            ))}
          </div>
        ) : undefined
      }
    >
      {error ? (
        <p className="text-sm text-status-blocked-fg">{error}</p>
      ) : c ? (
        <div className="flex flex-col gap-4">
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {tiles.map((t) => (
              <div key={t.label} className="rounded-md border border-border bg-surface-card px-3 py-2">
                <dt className="truncate text-xs text-text-muted">{t.label}</dt>
                <dd className="font-mono text-lg font-semibold">{moneyCompact(t.v, c.currency)}</dd>
              </div>
            ))}
          </dl>
          <div>
            <p className="mb-1 text-xs text-text-muted">Last 6 months: payments received and cost booked</p>
            <div className="h-[200px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={c.monthly} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                  <XAxis dataKey="month" tick={{ fontSize: 10, fill: "var(--muted-foreground)" }} tickLine={false} axisLine={false} />
                  <YAxis tick={{ fontSize: 10, fill: "var(--muted-foreground)" }} tickLine={false} axisLine={false} width={56} tickFormatter={(v: number) => moneyCompact(v, c.currency)} />
                  <Tooltip
                    contentStyle={{ fontSize: 11, borderRadius: 6 }}
                    formatter={(value, name) => [moneyCompact(Number(value), c.currency), name]}
                  />
                  <Legend wrapperStyle={{ fontSize: 11 }} iconType="square" iconSize={8} />
                  <Bar dataKey="received" name="Received" fill="var(--chart-5)" radius={[2, 2, 0, 0]} />
                  <Bar dataKey="cost" name="Cost booked" fill="var(--chart-1)" radius={[2, 2, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
          <p className="text-xs text-text-muted">
            Certified = certified and paid claims. Cost booked excludes purchase-order commitments. Cost uses the amount in the company base currency.
          </p>
        </div>
      ) : null}
    </ChartCard>
  );
}
