"use client";

import { useEffect, useRef, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Loader2, ScrollText, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PayslipCard } from "@/components/hr/payroll/payslip-card";
import { getEmployeeBankAccountByEmployeeIdWithIsPrimary, getPayrollEntryByPeriodIdAndEmployeeId, getProfileById, listPayrollEntriesByEmployeeIdWithStatusDraft, listPayrollPeriods } from "@/lib/hr/hr-queries";

interface Period {
  id: string;
  label: string;
  period_year: number;
  period_month: number;
  start_date: string;
  end_date: string;
}

interface EntryLine {
  amount: number;
  note: string | null;
  payroll_component_types: { code: string; name: string; category: string };
}

interface Entry {
  id: string;
  gross_salary: number;
  total_deductions: number;
  net_salary: number;
  working_days: number;
  present_days: number;
  leave_days: number;
  ot_hours: number;
  total_tos: number;
  total_nssf_ee: number;
  total_nssf_er: number;
  tax_relief_khr: number;
  taxable_income: number;
  exchange_rate: number;
  status: string;
  payroll_entry_lines: EntryLine[];
}

interface Profile {
  employee_id: string | null;
  full_name: string;
  department: string;
  job_title: string;
}

interface BankAccount {
  bank_name: string;
  account_number: string;
}

function MyPayslipInner() {
  const searchParams = useSearchParams();
  const preselectedEntryId = searchParams.get("entry");

  const [loading, setLoading] = useState(true);
  const [periods, setPeriods] = useState<Period[]>([]);
  const [selectedPeriodId, setSelectedPeriodId] = useState<string>("");
  const [entry, setEntry] = useState<Entry | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [bank, setBank] = useState<BankAccount | null>(null);
  const [loadingEntry, setLoadingEntry] = useState(false);
  const [currentUserId, setCurrentUserId] = useState<string>("");
  const printRef = useRef<HTMLDivElement>(null);

  // The payslip prints in the light colours whatever theme the screen uses.
  useEffect(() => {
    const light = () => printRef.current?.setAttribute("data-theme", "light");
    const restore = () => printRef.current?.removeAttribute("data-theme");
    window.addEventListener("beforeprint", light);
    window.addEventListener("afterprint", restore);
    return () => {
      window.removeEventListener("beforeprint", light);
      window.removeEventListener("afterprint", restore);
    };
  }, []);

  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) { setLoading(false); return; }
      const uid = data.user.id;
      setCurrentUserId(uid);

      const [profRes, bankRes, periodsRes] = await Promise.all([
        getProfileById(uid, "employee_id, full_name, department, job_title"),
        getEmployeeBankAccountByEmployeeIdWithIsPrimary(uid, "bank_name, account_number"),
        listPayrollPeriods("id, label, period_year, period_month, start_date, end_date"),
      ]);

      setProfile(profRes.data as Profile | null);
      setBank(bankRes.data as BankAccount | null);

      // Only show periods where user has a non-draft entry
      const allPeriods = (periodsRes.data || []) as Period[];
      const entryRes = await listPayrollEntriesByEmployeeIdWithStatusDraft(uid);

      const eligiblePeriodIds = new Set((entryRes.data || []).map((e: { period_id: string }) => e.period_id));
      const visiblePeriods = allPeriods.filter((p) => eligiblePeriodIds.has(p.id));
      setPeriods(visiblePeriods);

      if (visiblePeriods.length > 0) {
        setSelectedPeriodId(visiblePeriods[0].id);
      }
      setLoading(false);
    });
  }, []);

  useEffect(() => {
    if (!selectedPeriodId || !currentUserId) return;
    window.setTimeout(() => { setLoadingEntry(true); setEntry(null); }, 0);
    const supabase = createClient();
    getPayrollEntryByPeriodIdAndEmployeeId(selectedPeriodId, currentUserId)
      .then(({ data }) => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        setEntry(data as any);
        setLoadingEntry(false);
      });
  }, [selectedPeriodId, currentUserId]);

  const selectedPeriod = periods.find((p) => p.id === selectedPeriodId);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-7 w-7 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-3xl">
      {/* White paper; no page margin, so the browser adds no date or address lines. */}
      <style>{"@media print { @page { size: A4; margin: 0 } html, body { background: white !important } .print-area { padding: 12mm } }"}</style>
      <div className="flex items-center justify-between">
        <div className="-ml-56">
          <h2 className="text-2xl font-bold tracking-tight">My Payslip</h2>
          <p className="text-muted-foreground text-sm">View and download your monthly payslips</p>
        </div>
      </div>

      {periods.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-center gap-3">
          <ScrollText className="h-10 w-10 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">No payslips available yet.</p>
          <p className="text-xs text-muted-foreground">Your payslips will appear here once HR has processed your payroll.</p>
        </div>
      ) : (
        <>
          {/* Toolbar: period selector + print, in one row, hidden when printing */}
          <div className="flex items-center justify-between gap-3 flex-wrap print:hidden">
            <div className="flex items-center gap-3 flex-wrap">
              <label className="text-sm text-muted-foreground">Period:</label>
              <div className="flex gap-2 flex-wrap">
                {periods.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => setSelectedPeriodId(p.id)}
                    className={`rounded-full px-3 py-1 text-xs font-medium border transition-colors ${
                      selectedPeriodId === p.id
                        ? "bg-primary text-primary-foreground border-primary"
                        : "bg-background border-border text-muted-foreground hover:bg-muted"
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
            {entry && (
              <Button variant="outline" size="sm" className="gap-2" onClick={() => window.print()}>
                <Printer className="h-4 w-4" /> Print / Save PDF
              </Button>
            )}
          </div>

          {/* Payslip — .print-area is the only thing printed; see globals.css */}
          {loadingEntry ? (
            <div className="flex items-center justify-center py-10">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          ) : entry && selectedPeriod && profile ? (
            <div ref={printRef} className="print-area ml-6 text-foreground print:ml-0">
            <PayslipCard
              data={{
                period_label: selectedPeriod.label,
                period_start: selectedPeriod.start_date,
                period_end: selectedPeriod.end_date,
                employee_code: profile.employee_id ?? undefined,
                full_name: profile.full_name,
                department: profile.department,
                job_title: profile.job_title,
                gross_salary: entry.gross_salary,
                total_deductions: entry.total_deductions,
                net_salary: entry.net_salary,
                working_days: entry.working_days,
                present_days: entry.present_days,
                leave_days: entry.leave_days,
                ot_hours: entry.ot_hours,
                total_tos: entry.total_tos,
                total_nssf_ee: entry.total_nssf_ee,
                total_nssf_er: entry.total_nssf_er,
                tax_relief_khr: entry.tax_relief_khr,
                taxable_income: entry.taxable_income,
                exchange_rate: entry.exchange_rate,
                payroll_status: entry.status,
                bank_name: bank?.bank_name,
                bank_account: bank?.account_number ? bank.account_number.slice(-4) : undefined,
                lines: entry.payroll_entry_lines.map((l) => ({
                  name: l.payroll_component_types?.name ?? "Unknown",
                  category: l.payroll_component_types?.category ?? "earning",
                  amount: l.amount,
                  code: l.payroll_component_types?.code,
                  note: l.note ?? undefined,
                })),
              }}
            />
            </div>
          ) : (
            <p className="text-sm text-muted-foreground py-4">No payslip data for this period.</p>
          )}
        </>
      )}
    </div>
  );
}

export default function MyPayslipPage() {
  return (
    <Suspense fallback={<div className="flex items-center justify-center py-20"><Loader2 className="h-7 w-7 animate-spin text-muted-foreground" /></div>}>
      <MyPayslipInner />
    </Suspense>
  );
}
