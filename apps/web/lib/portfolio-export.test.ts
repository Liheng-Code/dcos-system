import { describe, expect, it } from "vitest";
import { portfolioCsvName, portfolioCsvRows } from "./portfolio-export";
import type { HealthRow } from "./portfolio-health-service";

const row = (o: Partial<HealthRow> = {}): HealthRow => ({
  id: "1", code: "P-1", name: "Tower, A", status: "active", manager: null, currency: "USD", contractValue: 1500.5,
  progress: 42.345, spi: 0.9, cpi: null, tasks: 10, delayedTasks: 2, hseOpen: 1, pendingApprovals: 3, oldestPendingDays: 9,
  metrics: { bac: 1000, ev: 400, pv: 450, ac: 380, eac: 950, cv: 20, plannedPct: 45, earnedPct: 40 },
  health: { schedule: "amber", cost: null, hse: "amber", approvals: "amber", overall: "amber", reasons: ["Schedule index 0.90", "1 open HSE incident"] },
  ...o,
});

describe("portfolio CSV", () => {
  it("has one header and one line per project, with the same number of columns", () => {
    for (const kind of ["health", "cost", "progress"] as const) {
      const rows = portfolioCsvRows(kind, [row(), row({ id: "2" })]);
      expect(rows).toHaveLength(3);
      expect(new Set(rows.map((r) => r.length)).size).toBe(1);
    }
  });
  it("writes plain numbers, blank for missing values, and joins the reasons", () => {
    const [, r] = portfolioCsvRows("health", [row()]);
    expect(r).toContain("42.3");
    expect(r).toContain("1500.50");
    expect(r).toContain("Schedule index 0.90; 1 open HSE incident");
    expect(r[8]).toBe(""); // CPI unknown
  });
  it("leaves the cost columns blank when the S-curve could not be read", () => {
    const [, r] = portfolioCsvRows("cost", [row({ metrics: null })]);
    expect(r.slice(5)).toEqual(Array(6).fill(""));
  });
  it("names the file by kind and date", () => {
    expect(portfolioCsvName("cost", new Date("2026-12-09T10:00:00Z"))).toBe("projects-cost-2026-12-09.csv");
  });
});
