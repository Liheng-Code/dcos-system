"use client";

import { FileText, BarChart2, TrendingUp, DollarSign, Package, AlertTriangle, HardHat, Clock, ClipboardList, Loader2 } from "lucide-react";
import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

const REPORT_GROUPS = [
  {
    title: "Executive",
    reports: [
      { href: "/dashboard", label: "Executive dashboard", icon: BarChart2, desc: "Cross-module KPIs and trends", color: "bg-surface-info-soft text-text-link" },
    ],
  },
  {
    title: "Financial",
    reports: [
      { href: "/dashboard/account/reports/trial-balance", label: "Trial balance", icon: DollarSign, desc: "General ledger trial balance", color: "bg-status-ontrack-bg text-status-ontrack-fg" },
      { href: "/dashboard/account/reports/profit-loss", label: "Profit & loss", icon: TrendingUp, desc: "Income and expense summary", color: "bg-status-ontrack-bg text-status-ontrack-fg" },
      { href: "/dashboard/account/reports/balance-sheet", label: "Balance sheet", icon: FileText, desc: "Assets, liabilities, equity", color: "bg-status-ontrack-bg text-status-ontrack-fg" },
      { href: "/dashboard/account/reports/cash-flow", label: "Cash flow", icon: DollarSign, desc: "Cash flow forecast", color: "bg-status-ontrack-bg text-status-ontrack-fg" },
      { href: "/dashboard/account/reports/ap-aging", label: "AP aging", icon: Clock, desc: "Supplier invoice aging", color: "bg-status-ontrack-bg text-status-ontrack-fg" },
      { href: "/dashboard/account/reports/ar-aging", label: "AR aging", icon: Clock, desc: "Client invoice aging", color: "bg-status-ontrack-bg text-status-ontrack-fg" },
      { href: "/dashboard/account/reports/budget-vs-actual", label: "Budget vs actual", icon: TrendingUp, desc: "Budget variance analysis", color: "bg-status-ontrack-bg text-status-ontrack-fg" },
    ],
  },
  {
    title: "Planning & schedule",
    reports: [
      { href: "/dashboard/planning/reports", label: "Schedule Reports", icon: Clock, desc: "Delay analysis, milestones", color: "bg-status-ontrack-bg text-status-ontrack-fg" },
      { href: "/dashboard/planning/comparison", label: "Plan comparison", icon: BarChart2, desc: "Baseline vs planned variance", color: "bg-status-ontrack-bg text-status-ontrack-fg" },
    ],
  },
  {
    title: "Operations",
    reports: [
      { href: "/dashboard/procurement", label: "Procurement status", icon: Package, desc: "PR/PO status overview", color: "bg-status-atrisk-bg text-status-atrisk-fg" },
      { href: "/dashboard/hse", label: "HSE dashboard", icon: AlertTriangle, desc: "Safety metrics and incidents", color: "bg-status-blocked-bg text-status-blocked-fg" },
      { href: "/dashboard/site", label: "Site dashboard", icon: HardHat, desc: "Daily reports and progress", color: "bg-status-atrisk-bg text-status-atrisk-fg" },
      { href: "/dashboard/documents/controller", label: "Document status", icon: ClipboardList, desc: "Document control KPIs", color: "bg-trade-finishes/10 text-trade-finishes" },
    ],
  },
];

export default function ReportsHubPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Reports</h1>
        <p className="text-sm text-muted-foreground">Consolidated report listing across all modules</p>
      </div>

      {REPORT_GROUPS.map((group) => (
        <div key={group.title} className="space-y-3">
          <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">{group.title}</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {group.reports.map((report) => (
              <Link key={report.href} href={report.href}>
                <Card className="h-full transition-colors hover:bg-muted/50 cursor-pointer">
                  <CardContent className="flex items-start gap-3 p-4">
                    <div className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-lg", report.color)}>
                      <report.icon className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold">{report.label}</p>
                      <p className="text-xs text-muted-foreground">{report.desc}</p>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
