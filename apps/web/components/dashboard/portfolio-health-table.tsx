"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Download, Settings2 } from "lucide-react";
import { toast } from "sonner";
import { ChartCard } from "@/components/dashboard/chart-card";
import { useProject } from "@/components/dashboard/project-context";
import { StatusPill, type DsStatus } from "@/components/ui/status-pill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { getPortfolioHealth, saveHealthSettings, type HealthRow, type PortfolioHealth } from "@/lib/portfolio-health-service";
import type { HealthSettings, Rag } from "@/lib/portfolio-health";
import type { PortfolioFilters } from "@/lib/portfolio-filters";
import { downloadCsv } from "@/lib/csv-export";
import { portfolioCsvName, portfolioCsvRows } from "@/lib/portfolio-export";

// Project health table (doc 02-01-00-01, phase 2): one row per current delivery project, worst first.
// The health rule is data, not code: the limits below come from portfolio_health_settings.

const PILL: Record<Rag, { status: DsStatus; label: string }> = {
  green: { status: "ontrack", label: "On track" },
  amber: { status: "atrisk", label: "At risk" },
  red: { status: "blocked", label: "Critical" },
};
const RANK: Record<Rag, number> = { red: 0, amber: 1, green: 2 };
const TONE: Record<Rag, string> = { green: "text-text-body", amber: "text-status-atrisk-fg", red: "text-status-blocked-fg" };
const STATUS_LABEL: Record<string, string> = { pending_approval: "Pending approval", active: "Active", on_hold: "On hold" };

const money = (v: number | null, c: string) =>
  v == null ? "-" : new Intl.NumberFormat("en-US", { style: "currency", currency: c, notation: "compact", maximumFractionDigits: 1 }).format(v);

function Cell({ rag, children }: { rag: Rag | null; children: React.ReactNode }) {
  return <span className={`font-mono text-xs ${rag ? TONE[rag] : "text-text-muted"}`}>{children}</span>;
}

const RULES: { key: keyof HealthSettings; label: string; hint: string; step: string }[] = [
  { key: "spi_amber", label: "Schedule index (SPI) below, amber", hint: "ahead of plan is 1.00", step: "0.01" },
  { key: "spi_red", label: "Schedule index below, critical", hint: "", step: "0.01" },
  { key: "cpi_amber", label: "Cost index (CPI) below, amber", hint: "on budget is 1.00", step: "0.01" },
  { key: "cpi_red", label: "Cost index below, critical", hint: "", step: "0.01" },
  { key: "delayed_pct_amber", label: "Delayed or blocked tasks, amber (%)", hint: "share of all tasks", step: "1" },
  { key: "delayed_pct_red", label: "Delayed or blocked tasks, critical (%)", hint: "", step: "1" },
  { key: "approval_days_amber", label: "Oldest waiting approval, amber (days)", hint: "PR, PO, claim, VO", step: "1" },
  { key: "approval_days_red", label: "Oldest waiting approval, critical (days)", hint: "", step: "1" },
  { key: "hse_open_amber", label: "Open HSE incidents, amber", hint: "reported or investigating", step: "1" },
  { key: "hse_open_red", label: "Open HSE incidents, critical", hint: "", step: "1" },
];

function RulesDialog({ settings, onClose, onSaved }: { settings: HealthSettings; onClose: () => void; onSaved: () => void }) {
  const [draft, setDraft] = useState<Record<string, string>>(() => Object.fromEntries(RULES.map((r) => [r.key, String(settings[r.key])])));
  const [saving, setSaving] = useState(false);

  async function save() {
    const next = Object.fromEntries(RULES.map((r) => [r.key, Number(draft[r.key])])) as unknown as HealthSettings;
    if (RULES.some((r) => !Number.isFinite(next[r.key]) || next[r.key] < 0)) return toast.error("Every limit must be a number, zero or more");
    setSaving(true);
    try {
      await saveHealthSettings(next);
      toast.success("Health rules saved");
      onSaved();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Project health rules</DialogTitle>
          <DialogDescription>
            A project is as healthy as its worst measure. Critical limits must be at least as strict as the amber ones.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          {RULES.map((r) => (
            <label key={r.key} className="flex flex-col gap-1 text-xs text-text-muted">
              {r.label}
              <Input
                type="number"
                inputMode="decimal"
                min={0}
                step={r.step}
                value={draft[r.key]}
                onChange={(e) => setDraft((d) => ({ ...d, [r.key]: e.target.value }))}
              />
              {r.hint && <span className="text-[11px]">{r.hint}</span>}
            </label>
          ))}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button onClick={save} disabled={saving}>{saving ? "Saving..." : "Save rules"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** One load of portfolio_health and the S-curves, shared by the health map, health mix and table. */
export function usePortfolioHealth(filters: PortfolioFilters) {
  const [data, setData] = useState<PortfolioHealth | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let alive = true;
    getPortfolioHealth(filters)
      .then((d) => { if (alive) { setData(d); setError(null); } })
      .catch((e: unknown) => { if (alive) setError(e instanceof Error ? e.message : "Could not load project health"); });
    return () => { alive = false; };
  }, [version, filters]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  return { data, error, reload };
}

export function PortfolioHealthTable({ data, error, onRulesSaved }: { data: PortfolioHealth | null; error: string | null; onRulesSaved: () => void }) {
  const { setSelectedProjectId } = useProject();
  const [rulesOpen, setRulesOpen] = useState(false);

  const rows = useMemo(
    () => [...(data?.rows ?? [])].sort((a, b) => RANK[a.health.overall] - RANK[b.health.overall] || a.name.localeCompare(b.name)),
    [data],
  );
  const counts = { red: 0, amber: 0, green: 0 } as Record<Rag, number>;
  for (const r of rows) counts[r.health.overall] += 1;

  return (
    <>
      <ChartCard
        title="Project health"
        description={data ? `${counts.red} critical, ${counts.amber} at risk, ${counts.green} on track. Click a project to open its control room.` : "Current delivery projects, worst first"}
        loading={!data && !error}
        empty={!!data && rows.length === 0}
        emptyText="No current delivery projects"
        action={
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => downloadCsv(portfolioCsvName("health"), portfolioCsvRows("health", rows))} disabled={!data || rows.length === 0}>
              <Download aria-hidden="true" /> Export
            </Button>
            <Button variant="outline" size="sm" onClick={() => setRulesOpen(true)} disabled={!data}>
              <Settings2 aria-hidden="true" /> Rules
            </Button>
          </div>
        }
      >
        {error ? (
          <p className="text-sm text-status-blocked-fg">{error}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[920px] text-left text-sm">
              <thead>
                <tr className="border-b border-border text-xs uppercase tracking-wide text-text-muted">
                  <th className="py-2 pr-3 font-medium">Project</th>
                  <th className="px-3 py-2 font-medium">Health</th>
                  <th className="px-3 py-2 font-medium">Progress</th>
                  <th className="px-3 py-2 font-medium">Schedule</th>
                  <th className="px-3 py-2 font-medium">Cost</th>
                  <th className="px-3 py-2 font-medium">Delayed</th>
                  <th className="px-3 py-2 font-medium">HSE open</th>
                  <th className="px-3 py-2 font-medium">Approvals</th>
                  <th className="py-2 pl-3 text-right font-medium">Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((r) => (
                  <HealthRowView key={r.id} r={r} onOpen={() => setSelectedProjectId(r.id)} />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </ChartCard>
      {rulesOpen && data && (
        <RulesDialog
          settings={data.settings}
          onClose={() => setRulesOpen(false)}
          onSaved={() => { setRulesOpen(false); onRulesSaved(); }}
        />
      )}
    </>
  );
}

function HealthRowView({ r, onOpen }: { r: HealthRow; onOpen: () => void }) {
  const h = r.health;
  const pill = PILL[h.overall];
  return (
    <tr className="cursor-pointer hover:bg-muted/40" onClick={onOpen}>
      <td className="py-2 pr-3">
        <button type="button" className="text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <span className="block font-medium">{r.name}</span>
          <span className="block font-mono text-xs text-text-muted">
            {r.code} · {STATUS_LABEL[r.status] ?? r.status}{r.manager ? ` · ${r.manager}` : ""}
          </span>
        </button>
      </td>
      <td className="px-3 py-2">
        <span title={h.reasons.length ? h.reasons.join("\n") : "Within all limits"}>
          <StatusPill status={pill.status} label={pill.label} size="sm" />
        </span>
      </td>
      <td className="px-3 py-2">
        <span className="flex items-center gap-2">
          <span className="h-1.5 w-16 overflow-hidden rounded-sm bg-muted">
            <span className="block h-full bg-primary" style={{ width: `${Math.min(100, Math.max(0, r.progress))}%` }} />
          </span>
          <span className="font-mono text-xs">{Math.round(r.progress)}%</span>
        </span>
      </td>
      <td className="px-3 py-2"><Cell rag={h.schedule}>{r.spi == null ? "-" : `SPI ${r.spi.toFixed(2)}`}</Cell></td>
      <td className="px-3 py-2"><Cell rag={h.cost}>{r.cpi == null ? "-" : `CPI ${r.cpi.toFixed(2)}`}</Cell></td>
      <td className="px-3 py-2">
        <Cell rag={r.tasks > 0 && r.delayedTasks > 0 ? h.schedule : null}>{r.delayedTasks}/{r.tasks}</Cell>
      </td>
      <td className="px-3 py-2"><Cell rag={h.hse}>{r.hseOpen}</Cell></td>
      <td className="px-3 py-2">
        <Cell rag={h.approvals}>{r.pendingApprovals > 0 ? `${r.pendingApprovals} (oldest ${r.oldestPendingDays}d)` : "0"}</Cell>
      </td>
      <td className="py-2 pl-3 text-right font-mono text-xs">{money(r.contractValue, r.currency)}</td>
    </tr>
  );
}
