"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Cell, LabelList,
} from "recharts";
import {
  getBidSummaries,
  getDirectWorksTotal,
  getPreliminariesTotal,
  type TenderBidSummary,
} from "@/lib/qs/tender-cost-service";
import { EmptyState, FigureStrip, Loading, PageBar, Panel, money } from "./summary-ui";

const fmt = money;
const fmtPct = (n: number) => `${Number(n).toFixed(1)}%`;
const fmtShort = (n: number) => {
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(0)}k`;
  return `$${n.toFixed(0)}`;
};

export function ProjectBudgetTab({ tenderId }: { tenderId: string }) {
  const [loading, setLoading] = useState(true);
  const [bidSummary, setBidSummary] = useState<TenderBidSummary | null>(null);
  const [directWorks, setDirectWorks] = useState(0);
  const [preliminaries, setPreliminaries] = useState(0);

  useEffect(() => {
    setLoading(true);
    Promise.all([
      getBidSummaries(tenderId),
      getDirectWorksTotal(tenderId),
      getPreliminariesTotal(tenderId),
    ])
      .then(([summaries, dw, pl]) => {
        setBidSummary(summaries[0] ?? null);
        setDirectWorks(dw);
        setPreliminaries(pl);
      })
      .catch((e) => toast.error(e instanceof Error ? e.message : "Failed to load"))
      .finally(() => setLoading(false));
  }, [tenderId]);

  if (loading) return <Loading />;

  if (!bidSummary) {
    return (
      <div className="space-y-4">
        <PageBar title="Budget" note="Net cost, tender price and margin from the latest bid revision." />
        <EmptyState title="No bid revision yet">Create one on the Bid page first.</EmptyState>
      </div>
    );
  }

  const bs = bidSummary;
  const netCost =
    directWorks + preliminaries + Number(bs.subcontract_cost || 0);
  const subtotalBeforeVat =
    netCost +
    Number(bs.overhead_amount || 0) +
    Number(bs.contingency || 0) +
    Number(bs.risk_allowance || 0) +
    Number(bs.profit_amount || 0);
  const sellingCost = subtotalBeforeVat + Number(bs.vat_amount || 0);
  const marginCost = sellingCost - netCost;
  const marginPct = netCost > 0 ? (marginCost / netCost) * 100 : 0;

  const barData = [
    { name: "Direct Works", amount: directWorks },
    { name: "Preliminaries", amount: preliminaries },
    { name: "Subcontract", amount: Number(bs.subcontract_cost || 0) },
    { name: "Overhead", amount: Number(bs.overhead_amount || 0) },
    { name: "Contingency", amount: Number(bs.contingency || 0) },
    { name: "Risk Allowance", amount: Number(bs.risk_allowance || 0) },
    { name: "Profit", amount: Number(bs.profit_amount || 0) },
    { name: "VAT", amount: Number(bs.vat_amount || 0) },
  ].filter((d) => d.amount > 0);

  const barColors = [
    "var(--chart-1)",
    "var(--chart-2)",
    "var(--chart-3)",
    "var(--chart-5)",
    "var(--chart-4)",
    "var(--trade-sitework)",
    "var(--trade-concrete)",
    "var(--status-draft-fg)",
  ];

  const status = bs.status.replace(/_/g, " ");

  return (
    <div className="space-y-4">
      <PageBar
        title="Budget"
        note={<>From bid <span className="font-medium text-foreground">Revision {bs.revision_no}</span> ({status}), with direct works and preliminaries as they stand now.</>}
      />
      <FigureStrip figures={[
        { label: "Net cost", value: fmt(netCost), hint: "direct works + prelims + subcontract" },
        { label: "Tender price", value: fmt(sellingCost), hint: "selling cost, incl. VAT", main: true },
        { label: "Margin", value: fmt(marginCost), tone: marginCost >= 0 ? "good" : "warn" },
        { label: "Margin %", value: fmtPct(marginPct), hint: "of net cost", tone: marginCost >= 0 ? "good" : "warn" },
      ]} />

      {Math.abs(Number(bs.total_bid_price || 0) - sellingCost) >= 0.01 && (
        <p className="rounded-lg border border-status-atrisk-line bg-status-atrisk-bg px-3 py-2 text-xs text-status-atrisk-fg">
          The bid revision says {fmt(Number(bs.total_bid_price || 0))}; the BOQ has changed since. Recalculate the revision on the Bid page.
        </p>
      )}

      {barData.length > 0 && (
        <Panel title="Build-up of the tender price" aside={`${barData.length} parts`}>
          <ResponsiveContainer width="100%" height={320}>
            <BarChart data={barData} margin={{ top: 16, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--line-hairline)" />
              <XAxis dataKey="name" tick={{ fontSize: 11 }} interval={0} height={30} />
              <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => fmtShort(Number(v))} width={56} />
              <Tooltip formatter={(value) => fmt(Number(value))} labelStyle={{ fontWeight: 600 }} />
              <Bar dataKey="amount" radius={[4, 4, 0, 0]} maxBarSize={56}>
                {barData.map((_, i) => (
                  <Cell key={i} fill={barColors[i % barColors.length]} />
                ))}
                <LabelList dataKey="amount" position="top" formatter={(v) => fmtShort(Number(v))} style={{ fontSize: 10 }} />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </Panel>
      )}

      {bs.notes && <p className="text-xs text-muted-foreground">Note on this revision: {bs.notes}</p>}
    </div>
  );
}
