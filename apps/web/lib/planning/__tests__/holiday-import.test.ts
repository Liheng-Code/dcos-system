import { describe, expect, it } from "vitest";
import { holidayChangeCount, planHolidayImport, type ExistingException } from "../holiday-import";
import { applyCalendarEdit, type CalendarSet } from "../calendar-change";

const holiday = (holiday_date: string, holiday_name: string) => ({ holiday_date, holiday_name });
const exception = (id: string, exception_date: string, over: Partial<ExistingException> = {}): ExistingException =>
  ({ id, exception_date, is_working: false, reason: "Holiday", source: "company", ...over });

describe("company holiday import", () => {
  it("adds holidays from the programme start and ignores earlier ones", () => {
    const plan = planHolidayImport([holiday("2026-01-07", "Victory Day"), holiday("2026-11-09", "Independence Day")], [], "2026-11-02");
    expect(plan.add).toEqual([{ date: "2026-11-09", reason: "Independence Day" }]);
  });

  it("joins two holidays on one date", () => {
    const plan = planHolidayImport([holiday("2026-11-09", "B"), holiday("2026-11-09", "A")], [], "2026-01-01");
    expect(plan.add).toEqual([{ date: "2026-11-09", reason: "A / B" }]);
  });

  it("renames and removes only what was imported", () => {
    const plan = planHolidayImport(
      [holiday("2026-11-09", "Independence Day"), holiday("2026-11-23", "Water Festival")],
      [
        exception("renamed", "2026-11-09", { reason: "Old name" }),
        exception("dropped", "2026-12-29"),
        exception("manual", "2026-11-23", { source: null, reason: "Site closed" }),
        exception("shutdown", "2026-12-30", { source: null }),
        exception("past", "2026-01-02"),
      ],
      "2026-11-02",
    );
    expect(plan.rename).toEqual([{ id: "renamed", date: "2026-11-09", reason: "Independence Day" }]);
    expect(plan.remove.map((r) => r.id)).toEqual(["dropped"]);
    expect(plan.add).toEqual([]);
    expect(holidayChangeCount(plan)).toBe(2);
  });

  it("keeps a holiday the planner made a working day", () => {
    const plan = planHolidayImport(
      [holiday("2026-11-09", "Independence Day")],
      [exception("w", "2026-11-09", { source: null, is_working: true })],
      "2026-11-02",
    );
    expect(plan.worked).toEqual([{ date: "2026-11-09", reason: "Independence Day" }]);
    expect(holidayChangeCount(plan)).toBe(0);
  });

  it("is applied to the calendar set, marking added rows as imported", () => {
    const set: CalendarSet = {
      rows: [],
      exceptions: [
        { id: "r", calendar_id: "cal", exception_date: "2026-11-09", is_working: false, reason: "Old", source: "company" },
        { id: "d", calendar_id: "cal", exception_date: "2026-12-29", is_working: false, reason: "Gone", source: "company" },
        { id: "o", calendar_id: "other", exception_date: "2026-11-23", is_working: false, reason: "Other", source: null },
      ],
    };
    const out = applyCalendarEdit(set, {
      kind: "import_holidays", calendarId: "cal",
      add: [{ date: "2026-11-23", reason: "Water Festival" }],
      rename: [{ id: "r", date: "2026-11-09", reason: "Independence Day" }],
      remove: [{ id: "d", date: "2026-12-29", reason: "Gone" }],
      worked: [],
    });
    expect(out.exceptions.map((e) => [e.calendar_id, e.exception_date, e.reason, e.source])).toEqual([
      ["cal", "2026-11-09", "Independence Day", "company"],
      ["other", "2026-11-23", "Other", null],
      ["cal", "2026-11-23", "Water Festival", "company"],
    ]);
  });
});
