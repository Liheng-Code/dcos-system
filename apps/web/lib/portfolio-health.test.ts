import { describe, expect, it } from "vitest";
import { assessHealth, type HealthInput, type HealthSettings } from "./portfolio-health";

const S: HealthSettings = {
  spi_amber: 0.95, spi_red: 0.85, cpi_amber: 0.95, cpi_red: 0.85,
  delayed_pct_amber: 10, delayed_pct_red: 25,
  approval_days_amber: 7, approval_days_red: 14,
  hse_open_amber: 1, hse_open_red: 3,
};
const OK: HealthInput = { spi: 1, cpi: 1, tasks: 100, delayedTasks: 0, hseOpen: 0, oldestPendingDays: 0, pendingApprovals: 0 };
const with_ = (p: Partial<HealthInput>) => assessHealth({ ...OK, ...p }, S);

describe("assessHealth", () => {
  it("is green when everything is within limits", () => {
    const r = with_({});
    expect(r.overall).toBe("green");
    expect(r.reasons).toEqual([]);
  });
  it("grades SPI and CPI on both limits", () => {
    expect(with_({ spi: 0.95 }).schedule).toBe("green");
    expect(with_({ spi: 0.94 }).schedule).toBe("amber");
    expect(with_({ spi: 0.84 }).schedule).toBe("red");
    expect(with_({ cpi: 0.9 }).cost).toBe("amber");
    expect(with_({ cpi: 0.8 }).cost).toBe("red");
  });
  it("takes the worst of the schedule index and the delayed-task share", () => {
    expect(with_({ spi: 1, delayedTasks: 30 }).schedule).toBe("red");
    expect(with_({ spi: 0.9, delayedTasks: 0 }).schedule).toBe("amber");
  });
  it("leaves schedule and cost unrated when there is no data, and does not turn them red", () => {
    const r = with_({ spi: null, cpi: null, tasks: 0 });
    expect(r.schedule).toBeNull();
    expect(r.cost).toBeNull();
    expect(r.overall).toBe("green");
  });
  it("grades open incidents and the age of the oldest approval", () => {
    expect(with_({ hseOpen: 1 }).hse).toBe("amber");
    expect(with_({ hseOpen: 3 }).hse).toBe("red");
    expect(with_({ pendingApprovals: 2, oldestPendingDays: 7 }).approvals).toBe("amber");
    expect(with_({ pendingApprovals: 2, oldestPendingDays: 14 }).approvals).toBe("red");
    expect(with_({ pendingApprovals: 0, oldestPendingDays: 30 }).approvals).toBe("green");
  });
  it("overall is the worst dimension and lists each reason", () => {
    const r = with_({ cpi: 0.9, hseOpen: 3 });
    expect(r.overall).toBe("red");
    expect(r.reasons).toEqual(["Cost index 0.90", "3 open HSE incidents"]);
  });
});
