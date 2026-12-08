"use client";

import { useEffect, useState } from "react";
import { ProjectCarousel } from "@/components/landing/project-carousel";
import { IsometricScene } from "@/components/landing/isometric-scene";
import { LandingKpiCard } from "@/components/landing/landing-kpi-card";
import { getLandingStats, type LandingStats } from "@/lib/landing-service";
import { cn } from "@/lib/utils";
import { Building2, Brain, Globe, ShieldCheck, GitBranch, LineChart, Lock, History, HardHat, Banknote } from "lucide-react";

const features = [
  {
    icon: ShieldCheck,
    text: "One source of truth",
    iconBg: "bg-status-ontrack-dot/15",
    iconColor: "text-status-ontrack-dot",
  },
  {
    icon: Building2,
    text: "Real-time collaboration",
    iconBg: "bg-blueprint-50/15",
    iconColor: "text-text-link",
  },
  {
    icon: Brain,
    text: "AI-powered insights",
    iconBg: "bg-trade-finishes/15",
    iconColor: "text-trade-finishes",
  },
  {
    icon: GitBranch,
    text: "End-to-end traceability",
    iconBg: "bg-status-atrisk-dot/15",
    iconColor: "text-status-atrisk-dot",
  },
  {
    icon: LineChart,
    text: "Live cost & schedule control",
    iconBg: "bg-blueprint-50/15",
    iconColor: "text-text-link",
  },
  {
    icon: Globe,
    text: "Global compliance",
    iconBg: "bg-status-blocked-dot/15",
    iconColor: "text-status-blocked-dot",
  },
];

const trustChips = [
  { icon: ShieldCheck, text: "Role-based access control" },
  { icon: Lock, text: "Encrypted in transit & at rest" },
  { icon: History, text: "Full audit trail" },
];

function formatCurrency(n: number): string {
  if (n >= 1_000_000_000) return `$${(n / 1_000_000_000).toFixed(1)}B`;
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(0)}K`;
  return `$${n.toFixed(0)}`;
}

export function LeftPanel() {
  const [stats, setStats] = useState<LandingStats | null>(null);

  useEffect(() => {
    getLandingStats().then(setStats);
  }, []);

  return (
    <div className="relative flex flex-col justify-center overflow-hidden bg-surface-inverse text-white md:col-span-3 min-h-[50vh] md:min-h-screen">
      <ProjectCarousel />
      <div className="absolute inset-0 bg-gradient-to-t from-graphite-100/90 via-graphite-100/70 to-graphite-100/50" />
      <div className="absolute inset-0 bg-gradient-to-r from-graphite-100/80 via-graphite-100/40 to-transparent" />
      <div
        className="absolute inset-0 opacity-[0.05]"
        style={{
          backgroundImage:
            "linear-gradient(to right, #60a5fa 1px, transparent 1px), linear-gradient(to bottom, #60a5fa 1px, transparent 1px)",
          backgroundSize: "40px 40px",
        }}
      />
      <IsometricScene />
      <div className="relative z-10 flex flex-col gap-6 px-8 md:px-12 lg:px-16 py-12 md:py-0">
        <div>
          <h1
            className="text-4xl font-bold tracking-tight text-white sm:text-5xl lg:text-6xl [text-shadow:0_2px_16px_rgba(0,0,0,0.7)]"
          >
            DCOS system
          </h1>
          <p className="mt-3 max-w-lg text-lg font-medium text-white/90 sm:text-xl [text-shadow:0_1px_8px_rgba(0,0,0,0.6)]">
            Next-generation construction project intelligence
          </p>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {features.map((feature) => (
            <div
              key={feature.text}
              className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 backdrop-blur-sm"
            >
              <div className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ring-1 ring-inset ring-white/10", feature.iconBg)}>
                <feature.icon className={cn("h-4 w-4", feature.iconColor)} />
              </div>
              <span className="text-sm font-medium text-white [text-shadow:0_1px_6px_rgba(0,0,0,0.6)]">{feature.text}</span>
            </div>
          ))}
        </div>
        {stats && stats.projectCount > 0 && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <LandingKpiCard
              label="Projects managed"
              value={String(stats.projectCount)}
              icon={HardHat}
              accentClass="bg-blueprint-50"
              iconBg="bg-blueprint-50/15"
              iconColor="text-text-link"
              subtitle="Across all active portfolios"
              href="/dashboard/projects"
            />
            <LandingKpiCard
              label="Contract value tracked"
              value={formatCurrency(stats.totalContractValue)}
              icon={Banknote}
              accentClass="bg-status-ontrack-dot"
              iconBg="bg-status-ontrack-dot/15"
              iconColor="text-status-ontrack-dot"
              subtitle="Live BOQ & cost data"
              href="/dashboard/qs"
            />
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          {trustChips.map((chip) => (
            <div
              key={chip.text}
              className="flex items-center gap-1.5 rounded-full border border-white/20 bg-black/40 px-3 py-1 backdrop-blur-sm"
            >
              <chip.icon className="h-3 w-3 text-text-link" />
              <span className="text-xs font-medium text-white/80">{chip.text}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
