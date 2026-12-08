import { CheckCircle, RotateCcw, Send, XCircle, type LucideIcon } from "lucide-react";
import type { ProcTransition } from "@/lib/procurement/procurement-transitions";

const VARIANT_CLASS: Record<ProcTransition["variant"], string> = {
  primary: "bg-graphite-40 hover:bg-graphite-40 text-white",
  approve: "bg-status-complete-dot hover:bg-status-complete-dot text-white",
  reject: "bg-status-blocked-dot hover:bg-status-blocked-dot text-white",
  warning: "bg-status-atrisk-dot hover:bg-status-atrisk-dot text-white",
  neutral: "bg-graphite-60 hover:bg-surface-inverse-2 text-white",
};

const VARIANT_ICON: Record<ProcTransition["variant"], LucideIcon> = {
  primary: Send,
  approve: CheckCircle,
  reject: XCircle,
  warning: RotateCcw,
  neutral: Send,
};

export function transitionClass(t: ProcTransition): string {
  return VARIANT_CLASS[t.variant];
}

export function transitionIcon(t: ProcTransition): LucideIcon {
  return VARIANT_ICON[t.variant];
}

/** Stable key for a transition (an edge can repeat a `to` from different `from` sets). */
export function transitionKey(t: ProcTransition): string {
  return `${t.to}:${t.label}`;
}
