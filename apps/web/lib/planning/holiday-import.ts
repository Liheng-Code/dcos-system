// Importing HR's company holiday list into a project work calendar (pure logic; data access in
// calendar-change-service.ts). Imported exceptions carry source = "company". Anything a planner added
// by hand is theirs: it is never renamed or removed, and an extra working day on a holiday stays.

export const COMPANY_SOURCE = "company";

export interface CompanyHoliday {
  holiday_date: string;
  holiday_name: string;
}

export interface ExistingException {
  id: string;
  exception_date: string;
  is_working: boolean;
  reason?: string | null;
  source?: string | null;
}

export interface HolidayImport {
  add: { date: string; reason: string }[];
  rename: { id: string; date: string; reason: string }[];
  /** Imported earlier, no longer in HR's list. */
  remove: { id: string; date: string; reason: string | null }[];
  /** Company holidays this calendar works on because a planner said so. */
  worked: { date: string; reason: string }[];
}

/**
 * What an import would change in one calendar. Only dates from `from` (the programme start) are
 * considered, so earlier years do not fill the calendar.
 */
export function planHolidayImport(holidays: CompanyHoliday[], existing: ExistingException[], from: string): HolidayImport {
  const names = new Map<string, string[]>();
  for (const h of holidays) {
    if (h.holiday_date < from) continue;
    names.set(h.holiday_date, [...(names.get(h.holiday_date) ?? []), h.holiday_name]);
  }
  const wanted = new Map([...names].map(([date, list]) => [date, [...list].sort().join(" / ")]));
  const byDate = new Map(existing.map((e) => [e.exception_date, e]));

  const plan: HolidayImport = { add: [], rename: [], remove: [], worked: [] };
  for (const [date, reason] of [...wanted].sort(([a], [b]) => a.localeCompare(b))) {
    const current = byDate.get(date);
    if (!current) plan.add.push({ date, reason });
    else if (current.source === COMPANY_SOURCE) {
      if (current.reason !== reason) plan.rename.push({ id: current.id, date, reason });
    } else if (current.is_working) plan.worked.push({ date, reason });
  }
  for (const e of existing) {
    if (e.source === COMPANY_SOURCE && e.exception_date >= from && !wanted.has(e.exception_date)) {
      plan.remove.push({ id: e.id, date: e.exception_date, reason: e.reason ?? null });
    }
  }
  plan.remove.sort((a, b) => a.date.localeCompare(b.date));
  return plan;
}

export const holidayChangeCount = (plan: HolidayImport) => plan.add.length + plan.rename.length + plan.remove.length;
