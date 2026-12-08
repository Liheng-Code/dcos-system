"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Plus, RefreshCw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  type QsExchangeRate,
  deleteExchangeRate,
  getExchangeRates,
  getProjectBaseCurrency,
  setProjectBaseCurrency,
  upsertExchangeRate,
} from "@/lib/qs/qs-service";

const COMMON_CURRENCIES = [
  { code: "USD", name: "US dollar" },
  { code: "EUR", name: "Euro" },
  { code: "GBP", name: "British pound" },
  { code: "AUD", name: "Australian dollar" },
  { code: "CAD", name: "Canadian dollar" },
  { code: "SGD", name: "Singapore dollar" },
  { code: "MYR", name: "Malaysian ringgit" },
  { code: "CNY", name: "Chinese yuan" },
  { code: "JPY", name: "Japanese yen" },
  { code: "AED", name: "UAE dirham" },
  { code: "SAR", name: "Saudi riyal" },
  { code: "QAR", name: "Qatari riyal" },
  { code: "INR", name: "Indian rupee" },
  { code: "IDR", name: "Indonesian rupiah" },
  { code: "THB", name: "Thai baht" },
];

const BLANK_RATE = { from_currency: "USD", to_currency: "USD", rate: "", effective_date: new Date().toISOString().split("T")[0], source: "" };

interface Props { projectId: string }

export function CurrencySettings({ projectId }: Props) {
  const [baseCurrency, setBase] = useState("USD");
  const [rates, setRates]       = useState<QsExchangeRate[]>([]);
  const [loading, setLoading]   = useState(true);
  const [saving, setSaving]     = useState(false);
  const [showAdd, setShowAdd]   = useState(false);
  const [form, setForm]         = useState(BLANK_RATE);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [base, rateList] = await Promise.all([
        getProjectBaseCurrency(projectId),
        getExchangeRates(projectId),
      ]);
      setBase(base);
      setRates(rateList);
    } catch (e: unknown) { toast.error(e instanceof Error ? e.message : "Failed to load currency settings"); }
    finally { setLoading(false); }
  }, [projectId]);

  useEffect(() => { void load(); }, [load]);

  async function handleSaveBase(currency: string) {
    setSaving(true);
    try {
      await setProjectBaseCurrency(projectId, currency);
      setBase(currency);
      toast.success(`Base currency set to ${currency}`);
    } catch (e: unknown) { toast.error(e instanceof Error ? e.message : "Failed to update base currency"); }
    finally { setSaving(false); }
  }

  async function handleAddRate() {
    const rateNum = parseFloat(form.rate);
    if (isNaN(rateNum) || rateNum <= 0) { toast.error("Rate must be a positive number."); return; }
    if (!form.effective_date) { toast.error("Effective date is required."); return; }
    if (form.from_currency === form.to_currency) { toast.error("From and To currencies must differ."); return; }
    setSaving(true);
    try {
      const entry = await upsertExchangeRate({
        project_id: projectId,
        from_currency: form.from_currency,
        to_currency: form.to_currency,
        rate: rateNum,
        effective_date: form.effective_date,
        source: form.source || null,
      });
      setRates((p) => {
        const idx = p.findIndex((r) => r.id === entry.id);
        return idx >= 0 ? p.map((r) => r.id === entry.id ? entry : r) : [entry, ...p];
      });
      setForm(BLANK_RATE);
      setShowAdd(false);
      toast.success("Exchange rate saved");
    } catch (e: unknown) { toast.error(e instanceof Error ? e.message : "Failed to save exchange rate"); }
    finally { setSaving(false); }
  }

  async function handleDelete(id: string) {
    try {
      await deleteExchangeRate(id);
      setRates((p) => p.filter((r) => r.id !== id));
      toast.success("Rate removed");
    } catch (e: unknown) { toast.error(e instanceof Error ? e.message : "Failed to delete rate"); }
  }

  if (loading) {
    return <div className="flex justify-center py-20"><Loader2 className="h-6 w-6 animate-spin text-text-faint" /></div>;
  }

  return (
    <div className="space-y-8">
      {/* Base Currency Card */}
      <div className="rounded-xl border border-line-hairline bg-surface-card p-6 shadow-ds-1">
        <h3 className="mb-1 text-sm font-semibold text-text-body">Project base currency</h3>
        <p className="mb-4 text-xs text-text-muted">
          All QS reports and budget summaries will display amounts in this currency.
          Cost transactions entered in other currencies will be converted using the exchange rates below.
        </p>
        <div className="flex flex-wrap gap-2">
          {COMMON_CURRENCIES.map((c) => (
            <button
              key={c.code}
              type="button"
              disabled={saving}
              onClick={() => void handleSaveBase(c.code)}
              className={cn(
                "rounded-lg border px-3 py-2 text-xs font-medium transition-colors",
                baseCurrency === c.code
                  ? "border-status-ontrack-dot bg-status-ontrack-bg text-status-ontrack-fg"
                  : "border-line-hairline bg-surface-card text-text-muted hover:bg-surface-hover",
              )}
            >
              {c.code}
              <span className="ml-1 font-normal text-text-faint">{c.name}</span>
            </button>
          ))}
        </div>
        <p className="mt-3 text-xs text-text-faint">
          Current base currency: <strong className="text-text-body">{baseCurrency}</strong>
        </p>
      </div>

      {/* Exchange Rates Table */}
      <div className="rounded-xl border border-line-hairline bg-surface-card shadow-ds-1">
        <div className="flex items-center justify-between border-b border-line-hairline px-5 py-4">
          <div>
            <h3 className="text-sm font-semibold text-text-body">Exchange rates</h3>
            <p className="text-xs text-text-muted">Used to convert foreign currency cost transactions to {baseCurrency}</p>
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" onClick={() => void load()} className="gap-1.5">
              <RefreshCw className="h-3.5 w-3.5" />
            </Button>
            <Button size="sm" onClick={() => setShowAdd(true)} className="gap-1.5">
              <Plus className="h-3.5 w-3.5" /> Add Rate
            </Button>
          </div>
        </div>

        {/* Add rate form */}
        {showAdd && (
          <div className="border-b border-line-hairline bg-surface-page p-4">
            <p className="mb-3 text-xs font-medium text-text-muted">New exchange rate</p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              <div className="space-y-1">
                <label className="font-mono text-[10px] uppercase tracking-[0.09em] text-text-faint">From</label>
                <select value={form.from_currency}
                  onChange={(e) => setForm((p) => ({ ...p, from_currency: e.target.value }))}
                  className="w-full rounded border border-border bg-surface-card px-2 py-1.5 text-xs outline-none focus:border-primary">
                  {COMMON_CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.code}</option>)}
                </select>
              </div>
              <div className="space-y-1">
                <label className="font-mono text-[10px] uppercase tracking-[0.09em] text-text-faint">To</label>
                <select value={form.to_currency}
                  onChange={(e) => setForm((p) => ({ ...p, to_currency: e.target.value }))}
                  className="w-full rounded border border-border bg-surface-card px-2 py-1.5 text-xs outline-none focus:border-primary">
                  {COMMON_CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.code}</option>)}
                </select>
              </div>
              <div className="space-y-1">
                <label className="font-mono text-[10px] uppercase tracking-[0.09em] text-text-faint">Rate</label>
                <input type="number" min="0.000001" step="any" value={form.rate}
                  onChange={(e) => setForm((p) => ({ ...p, rate: e.target.value }))}
                  placeholder="1.3500"
                  className="w-full rounded border border-border bg-surface-card px-2 py-1.5 text-xs outline-none focus:border-primary" />
              </div>
              <div className="space-y-1">
                <label className="font-mono text-[10px] uppercase tracking-[0.09em] text-text-faint">Effective Date</label>
                <input type="date" value={form.effective_date}
                  onChange={(e) => setForm((p) => ({ ...p, effective_date: e.target.value }))}
                  className="w-full rounded border border-border bg-surface-card px-2 py-1.5 text-xs outline-none focus:border-primary" />
              </div>
              <div className="space-y-1">
                <label className="font-mono text-[10px] uppercase tracking-[0.09em] text-text-faint">Source</label>
                <input value={form.source}
                  onChange={(e) => setForm((p) => ({ ...p, source: e.target.value }))}
                  placeholder="e.g. Central Bank"
                  className="w-full rounded border border-border bg-surface-card px-2 py-1.5 text-xs outline-none focus:border-primary" />
              </div>
            </div>
            <div className="mt-3 flex gap-2">
              <Button size="sm" onClick={() => void handleAddRate()} disabled={saving} className="gap-1.5">
                {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                Save Rate
              </Button>
              <Button size="sm" variant="outline" onClick={() => { setShowAdd(false); setForm(BLANK_RATE); }}>Cancel</Button>
            </div>
          </div>
        )}

        {rates.length === 0 ? (
          <div className="py-12 text-center text-sm text-text-faint">
            No exchange rates configured. Add rates to enable multi-currency cost entry.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="font-mono bg-surface-page text-[10px] uppercase tracking-[0.09em] text-text-faint">
                  <th className="px-4 py-2 text-left">From</th>
                  <th className="px-4 py-2 text-left">To</th>
                  <th className="px-4 py-2 text-right">Rate</th>
                  <th className="px-4 py-2 text-center">Effective Date</th>
                  <th className="px-4 py-2 text-left">Source</th>
                  <th className="px-4 py-2" />
                </tr>
              </thead>
              <tbody>
                {rates.map((r) => (
                  <tr key={r.id} className="border-t border-line-hairline hover:bg-surface-hover/40">
                    <td className="px-4 py-2">
                      <span className="rounded bg-surface-info-soft px-2 py-0.5 font-mono font-semibold text-tone-info-fg">{r.from_currency}</span>
                    </td>
                    <td className="px-4 py-2">
                      <span className="rounded bg-status-ontrack-bg px-2 py-0.5 font-mono font-semibold text-status-ontrack-fg">{r.to_currency}</span>
                    </td>
                    <td className="px-4 py-2 text-right font-mono font-medium text-text-body">
                      {Number(r.rate).toFixed(6)}
                    </td>
                    <td className="px-4 py-2 text-center text-text-muted">{r.effective_date}</td>
                    <td className="px-4 py-2 text-text-faint">{r.source ?? "—"}</td>
                    <td className="px-4 py-2 text-right">
                      <button onClick={() => void handleDelete(r.id)}
                        className="rounded p-1 text-text-faint hover:bg-status-blocked-bg hover:text-status-blocked-fg">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Usage Note */}
      <div className="rounded-lg bg-surface-info-soft px-4 py-3 text-xs text-tone-info-fg">
        <strong>How it works:</strong> When entering cost transactions, select the transaction currency and enter the rate at transaction date.
        The system automatically computes the base-currency equivalent amount for reporting.
        Exchange rates are stored per project so each project can manage its own rate table.
      </div>
    </div>
  );
}
