"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Wallet } from "lucide-react";
import { toast } from "sonner";
import {
  getAdvanceRecoveryBalance,
  getAdvanceRecoveryLedger,
} from "@/lib/qs/qs-service";

const fmt = (n: number) =>
  n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

interface Props { projectId: string; projectName?: string }

// Unlike retention, advance recovery has no release/approval workflow — entries
// are posted automatically when an IPC is certified (see updateClaimStatus in
// qs-service.ts), so this is a read-only register, not a form + ledger.
export function AdvanceRecoveryRegister({ projectId }: Props) {
  const [ledger, setLedger] = useState<Awaited<ReturnType<typeof getAdvanceRecoveryLedger>>>([]);
  const [balance, setBalance] = useState({ given: 0, recovered: 0, balance: 0 });
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [l, b] = await Promise.all([
        getAdvanceRecoveryLedger(projectId),
        getAdvanceRecoveryBalance(projectId),
      ]);
      setLedger(l);
      setBalance(b);
    } catch (error) { toast.error(error instanceof Error ? error.message : "Failed to load advance recovery ledger"); }
    finally { setLoading(false); }
  }, [projectId]);

  useEffect(() => { void Promise.resolve().then(() => load()); }, [load]);

  if (loading) {
    return <div className="flex justify-center py-20"><Loader2 className="h-6 w-6 animate-spin text-text-faint" /></div>;
  }

  return (
    <div className="space-y-6">
      {/* KPI cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-line-hairline bg-surface-card p-4 shadow-ds-1">
          <p className="font-mono text-[10px] uppercase tracking-[0.09em] text-text-faint">Advance given</p>
          <p className="mt-1 text-2xl font-semibold text-text-body">${fmt(balance.given)}</p>
          <p className="mt-1 text-xs text-text-faint">Contract value × advance %</p>
        </div>
        <div className="rounded-xl border border-line-hairline bg-surface-card p-4 shadow-ds-1">
          <p className="font-mono text-[10px] uppercase tracking-[0.09em] text-text-faint">Recovered to date</p>
          <p className="mt-1 text-2xl font-semibold text-status-ontrack-fg">${fmt(balance.recovered)}</p>
          <p className="mt-1 text-xs text-text-faint">Deducted from certified IPCs</p>
        </div>
        <div className="rounded-xl border border-status-blocked-bg bg-status-blocked-bg p-4 shadow-ds-1">
          <p className="font-mono text-[10px] uppercase tracking-[0.09em] text-status-blocked-dot">Outstanding balance</p>
          <p className="mt-1 text-2xl font-semibold text-status-blocked-fg">${fmt(balance.balance)}</p>
          <p className="mt-1 text-xs text-status-blocked-dot">Still to be recovered</p>
        </div>
      </div>

      <p className="text-sm text-text-muted">{ledger.length} recovery entr{ledger.length !== 1 ? "ies" : "y"}</p>

      {/* Ledger table */}
      {ledger.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-line-hairline py-16 text-center">
          <Wallet className="mb-2 h-8 w-8 text-text-faint" />
          <p className="text-sm text-text-faint">No advance recovery entries yet. Entries appear automatically when an IPC with a recovery amount is certified.</p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-line-hairline shadow-ds-1">
          <table className="w-full text-xs">
            <thead>
              <tr className="font-mono bg-surface-page text-[10px] uppercase tracking-[0.09em] text-text-faint">
                <th className="px-3 py-2 text-left">Date</th>
                <th className="px-3 py-2 text-left">IPC ref</th>
                <th className="px-3 py-2 text-left">Notes</th>
                <th className="px-3 py-2 text-right">Amount</th>
              </tr>
            </thead>
            <tbody>
              {ledger.map((entry) => (
                <tr key={entry.id} className="border-t border-line-hairline hover:bg-surface-hover/60">
                  <td className="px-3 py-2 text-text-muted">{entry.created_at.slice(0, 10)}</td>
                  <td className="px-3 py-2 font-mono text-text-muted">
                    {entry.claim_number != null ? `IPC #${entry.claim_number}` : "—"}
                  </td>
                  <td className="px-3 py-2 text-text-muted">{entry.notes ?? "—"}</td>
                  <td className="px-3 py-2 text-right font-semibold text-status-blocked-fg">-${fmt(entry.amount)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-line-strong bg-surface-page">
                <td colSpan={3} className="px-3 py-3 font-bold text-text-body">Outstanding balance</td>
                <td className="px-3 py-3 text-right font-bold text-status-blocked-fg">${fmt(balance.balance)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}
