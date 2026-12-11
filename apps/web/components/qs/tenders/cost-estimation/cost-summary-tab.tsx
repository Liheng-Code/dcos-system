"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Cell, LabelList,
} from "recharts";
import {
  getBoqItems,
  getPreliminariesItems,
  type TenderBoqItem,
  type TenderPreliminariesItem,
} from "@/lib/qs/tender-cost-service";
import { EmptyState, FigureStrip, Loading, PageBar, Panel, money } from "./summary-ui";

const fmtShort = (n: number) => {
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(0)}k`;
  return `$${n.toFixed(0)}`;
};

function groupByKey(items: TenderBoqItem[], mode: "floor" | "trade" | "budget_code"): { name: string; amount: number }[] {
  const map = new Map<string, number>();
  for (const item of items) {
    let key: string;
    if (mode === "floor") key = item.level || "All";
    else if (mode === "trade") key = item.section || "General";
    else key = item.budget_codes?.code || "Unclassified";
    map.set(key, (map.get(key) ?? 0) + Number(item.total_amount ?? 0));
  }
  return [...map.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([name, amount]) => ({ name, amount }));
}

const barColors = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)", "var(--trade-sitework)", "var(--trade-concrete)", "var(--blueprint-40)", "var(--status-draft-fg)", "var(--text-muted)"];

function MiniChart({ title, data }: { title: string; data: { name: string; amount: number }[] }) {
  if (data.length === 0) return null;
  const needsRotation = data.length > 6;
  return (
    <Panel title={title} aside={`${data.length} ${data.length === 1 ? "item" : "items"}`}>
      <ResponsiveContainer width="100%" height={260}>
        <BarChart data={data} margin={{ top: 16, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--line-hairline)" />
          <XAxis dataKey="name" tick={{ fontSize: 11 }} interval={0} angle={needsRotation ? -35 : 0} textAnchor={needsRotation ? "end" : "middle"} height={needsRotation ? 60 : 30} />
          <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => fmtShort(Number(v))} width={56} />
          <Tooltip formatter={(value) => money(Number(value))} labelStyle={{ fontWeight: 600 }} />
          <Bar dataKey="amount" radius={[4, 4, 0, 0]} maxBarSize={48}>
            {data.map((_, i) => (
              <Cell key={i} fill={barColors[i % barColors.length]} />
            ))}
            <LabelList dataKey="amount" position="top" formatter={(v) => fmtShort(Number(v))} style={{ fontSize: 10 }} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </Panel>
  );
}

export function CostSummaryTab({ tenderId }: { tenderId: string }) {
  const [boqItems, setBoqItems] = useState<TenderBoqItem[]>([]);
  const [prelimItems, setPrelimItems] = useState<TenderPreliminariesItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    Promise.all([getBoqItems(tenderId), getPreliminariesItems(tenderId)])
      .then(([b, p]) => { setBoqItems(b); setPrelimItems(p); })
      .catch((e) => toast.error(e instanceof Error ? e.message : "Failed to load"))
      .finally(() => setLoading(false));
  }, [tenderId]);

  if (loading) return <Loading />;

  const grandTotal = boqItems.reduce((s, i) => s + Number(i.total_amount ?? 0), 0);
  const prelimTotal = prelimItems.reduce((s, i) => s + Number(i.amount ?? 0), 0);

  const byFloor = groupByKey(boqItems, "floor");
  const byTrade = groupByKey(boqItems, "trade");
  const byBudgetCode = groupByKey(boqItems, "budget_code");
  const prelimChartData = prelimItems.map((p) => ({ name: p.code || p.description || "Item", amount: Number(p.amount ?? 0) })).sort((a, b) => b.amount - a.amount);

  const uncoded = boqItems.filter((i) => !i.budget_codes?.code).length;

  return (
    <div className="space-y-4">
      <PageBar title="Cost summary" note="Where the money goes: direct works by level, section and budget code, and the preliminaries." />
      <FigureStrip figures={[
        { label: "Direct works", value: money(grandTotal), hint: `${boqItems.length} BOQ lines` },
        { label: "Preliminaries", value: money(prelimTotal), hint: `${prelimItems.length} items` },
        { label: "Combined", value: money(grandTotal + prelimTotal), main: true },
        ...(uncoded ? [{ label: "Without budget code", value: uncoded, hint: "lines, shown as Unclassified", tone: "warn" as const }] : []),
      ]} />
      {boqItems.length === 0 && prelimItems.length === 0 ? (
        <EmptyState title="Nothing to summarise yet">Add BOQ lines or preliminaries first.</EmptyState>
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          <MiniChart title="Direct works by level" data={byFloor} />
          <MiniChart title="Direct works by section" data={byTrade} />
          <MiniChart title="Direct works by budget code" data={byBudgetCode} />
          <MiniChart title="Preliminaries" data={prelimChartData} />
        </div>
      )}
    </div>
  );
}
