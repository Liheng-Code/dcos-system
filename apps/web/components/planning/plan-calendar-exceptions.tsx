"use client";

import { useEffect, useState } from "react";
import { listPlanCalendarExceptionsByCalendarId } from "@/lib/planning/planning-queries";
import type { CalendarEdit } from "@/lib/planning/calendar-change";
import { checkCompanyHolidays, type HolidayImportCheck } from "@/lib/planning/calendar-change-service";
import { COMPANY_SOURCE, holidayChangeCount } from "@/lib/planning/holiday-import";
import { PlanCalendarImpactDialog } from "./plan-calendar-impact-dialog";
import { Plus, Loader2, Trash2, CalendarDays, ChevronDown, Download, Info } from "lucide-react";
import { useProject } from "@/components/dashboard/project-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";

export function PlanCalendarExceptions({ calendarId, calendarName }: { calendarId: string; calendarName: string }) {
  const { selectedProjectId } = useProject();
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showForm, setShowForm] = useState(false);

  const [exceptionDate, setExceptionDate] = useState("");
  const [isWorking, setIsWorking] = useState(false);
  const [reason, setReason] = useState("");
  // doc 35 I2: adding or removing a holiday is previewed, then saved with a recalculation
  const [pending, setPending] = useState<CalendarEdit | null>(null);

  useEffect(() => {
    if (!calendarId) { setRows([]); setLoading(false); return; }
    let active = true;
    setLoading(true);
    listPlanCalendarExceptionsByCalendarId(calendarId).then(({ data, error }) => {
      if (!active) return;
      if (error) toast.error(error.message);
      else setRows(data || []);
      setLoading(false);
    });
    return () => { active = false; };
  }, [calendarId]);

  // HR's company holiday list compared with this calendar; checked again after every save.
  const [holidayCheck, setHolidayCheck] = useState<HolidayImportCheck | null>(null);
  const [checkNonce, setCheckNonce] = useState(0);
  useEffect(() => {
    if (!calendarId || !selectedProjectId) return;
    let active = true;
    checkCompanyHolidays(selectedProjectId, calendarId)
      .then((result) => { if (active) setHolidayCheck(result); })
      .catch((error) => { if (active) toast.error(error instanceof Error ? error.message : "Company holidays could not be read"); });
    return () => { active = false; };
  }, [calendarId, selectedProjectId, checkNonce]);

  const holidayChanges = holidayCheck ? holidayChangeCount(holidayCheck.plan) : 0;
  const missingYears = holidayCheck?.listedToYear && holidayCheck.programmeToYear && holidayCheck.programmeToYear > holidayCheck.listedToYear;

  function reviewHolidays() {
    if (!holidayCheck) return;
    if (!holidayChanges) {
      toast.info("This calendar already matches the company holiday list.");
      return;
    }
    setPending({ kind: "import_holidays", calendarId, ...holidayCheck.plan });
  }

  function resetForm() { setExceptionDate(""); setIsWorking(false); setReason(""); }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!calendarId) return;
    setPending({ kind: "add_exception", calendarId, date: exceptionDate, isWorking, reason: reason || null });
  }

  function handleDelete(id: string) {
    setPending({ kind: "remove_exception", calendarId, exceptionId: id });
  }

  async function onSaved() {
    const added = pending?.kind === "add_exception";
    setPending(null);
    if (added) resetForm();
    setSaving(true);
    setCheckNonce((n) => n + 1);
    const { data, error } = await listPlanCalendarExceptionsByCalendarId(calendarId);
    if (error) toast.error(error.message);
    if (data) setRows(data);
    setSaving(false);
  }

  return (
    <div className="border-t border-border">
      {selectedProjectId && (
        <PlanCalendarImpactDialog projectId={selectedProjectId} edit={pending} onClose={() => setPending(null)} onSaved={() => void onSaved()} />
      )}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="flex items-center gap-2">
          <CalendarDays className="h-4 w-4 text-primary" />
          <div>
            <h2 className="text-sm font-semibold">Calendar exceptions</h2>
            <p className="text-xs text-muted-foreground">{calendarName} · holidays and extra working days</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {calendarId && (
            <Button size="sm" variant="outline" className="h-8" disabled={!holidayCheck} onClick={reviewHolidays}>
              <Download className="mr-1 h-4 w-4" />Import company holidays
            </Button>
          )}
          {calendarId && (
            <Button size="sm" variant={showForm ? "secondary" : "default"} className="h-8" onClick={() => setShowForm(value => !value)}>
              <Plus className="mr-1 h-4 w-4" />{showForm ? "Cancel" : "Add exception"}
              {!showForm && <ChevronDown className="ml-1 h-3.5 w-3.5" />}
            </Button>
          )}
        </div>
      </div>

      {calendarId && holidayCheck && (holidayChanges > 0 || missingYears) && (
        <div className="flex items-start gap-2 border-t border-status-atrisk-line bg-status-atrisk-bg px-4 py-2 text-xs text-status-atrisk-fg">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <div className="space-y-0.5">
            {holidayChanges > 0 && (
              <p>
                {holidayChanges} company holiday change{holidayChanges === 1 ? "" : "s"} from HR not in this calendar.{" "}
                <button type="button" className="font-semibold underline" onClick={reviewHolidays}>Review</button>
              </p>
            )}
            {missingYears && (
              <p>HR has entered holidays up to {holidayCheck.listedToYear}; this programme runs to {holidayCheck.programmeToYear}.</p>
            )}
          </div>
        </div>
      )}

      {calendarId && (
        <>
          {showForm && (
            <form onSubmit={handleSubmit} className="grid gap-3 border-b border-border bg-muted/20 p-4 sm:grid-cols-2 xl:grid-cols-[1fr_1fr_1.5fr_auto] xl:items-end">
              <div className="space-y-1.5">
                <Label htmlFor="calendar-exception-date">Date <span className="text-destructive">*</span></Label>
                <Input id="calendar-exception-date" type="date" value={exceptionDate} onChange={e => setExceptionDate(e.target.value)} required />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="calendar-exception-type">Type</Label>
                <select id="calendar-exception-type" className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm" value={isWorking ? "working" : "holiday"} onChange={e => setIsWorking(e.target.value === "working")}>
                  <option value="holiday">Holiday / non-working</option>
                  <option value="working">Extra working day</option>
                </select>
              </div>
              <div className="space-y-1.5 sm:col-span-2 xl:col-span-1">
                <Label htmlFor="calendar-exception-reason">Reason <span className="font-normal text-muted-foreground">· optional</span></Label>
                <Input id="calendar-exception-reason" value={reason} onChange={e => setReason(e.target.value)} placeholder="e.g. Public holiday or weather shutdown" />
              </div>
              <div className="flex justify-end sm:col-span-2 xl:col-span-1">
                <Button type="submit" disabled={saving || !exceptionDate}>{saving ? "Preparing…" : "Review change"}</Button>
              </div>
            </form>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/50">
                  <th className="px-4 py-2.5 text-left text-xs font-medium text-muted-foreground">Date</th>
                  <th className="px-4 py-2.5 text-left text-xs font-medium text-muted-foreground">Type</th>
                  <th className="px-4 py-2.5 text-left text-xs font-medium text-muted-foreground">Reason</th>
                  <th className="px-4 py-2.5"></th>
                </tr>
              </thead>
              <tbody>
                {rows.map(r => (
                  <tr key={r.id} className="border-b border-border/70 last:border-0">
                    <td className="px-4 py-2.5 font-medium tabular-nums">{r.exception_date?.slice(0, 10)}</td>
                    <td className="px-4 py-2.5">
                      <span className={`inline-flex items-center rounded-sm border px-2 py-0.5 text-xs font-medium ${r.is_working ? "border-status-ontrack-dot/20 bg-status-ontrack-dot/10 text-status-ontrack-fg" : "border-status-atrisk-dot/20 bg-status-atrisk-dot/10 text-status-atrisk-fg"}`}>
                        {r.is_working ? "Extra working day" : r.source === COMPANY_SOURCE ? "Company holiday" : "Holiday"}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-muted-foreground">{r.reason || "—"}</td>
                    <td className="px-4 py-2.5 text-right">
                      <Button variant="ghost" size="icon" className="h-8 w-8" aria-label={`Remove exception on ${r.exception_date?.slice(0, 10)}`} onClick={() => handleDelete(r.id)}><Trash2 className="h-4 w-4 text-muted-foreground hover:text-destructive" /></Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!loading && !rows.length && (
              <div className="px-4 py-8 text-center">
                <p className="text-sm font-medium">{showForm ? "No exceptions yet" : "This calendar has no exceptions"}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {showForm ? "Add a holiday or extra working day above." : "Use exceptions for public holidays, shutdowns, or scheduled weekend work."}
                </p>
                {!showForm && <Button size="sm" variant="outline" className="mt-3" onClick={() => setShowForm(true)}><Plus className="mr-1 h-3.5 w-3.5" />Add exception</Button>}
              </div>
            )}
            {loading && <div className="flex items-center justify-center gap-2 py-8 text-xs text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin text-primary" />Loading exceptions…</div>}
          </div>
        </>
      )}
    </div>
  );
}
