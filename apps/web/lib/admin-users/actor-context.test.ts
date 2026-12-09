import { describe, expect, it } from "vitest";
import { companyToday, hasCurrentAssignment } from "./actor-context";

const TODAY = "2026-12-09";

describe("hasCurrentAssignment", () => {
  it("accepts an assignment with no end date that has started", () => {
    expect(hasCurrentAssignment([{ valid_from: "2026-01-01", valid_to: null }], TODAY)).toBe(true);
  });
  it("accepts one that starts or ends today", () => {
    expect(hasCurrentAssignment([{ valid_from: TODAY, valid_to: null }], TODAY)).toBe(true);
    expect(hasCurrentAssignment([{ valid_from: "2026-01-01", valid_to: TODAY }], TODAY)).toBe(true);
  });
  it("rejects an expired assignment", () => {
    expect(hasCurrentAssignment([{ valid_from: "2026-01-01", valid_to: "2026-12-08" }], TODAY)).toBe(false);
  });
  it("rejects one that has not started yet", () => {
    expect(hasCurrentAssignment([{ valid_from: "2026-12-10", valid_to: null }], TODAY)).toBe(false);
  });
  it("is true when any one of several assignments is in force", () => {
    expect(
      hasCurrentAssignment(
        [{ valid_from: "2025-01-01", valid_to: "2025-12-31" }, { valid_from: "2026-06-01", valid_to: null }],
        TODAY,
      ),
    ).toBe(true);
  });
  it("is false for no assignments", () => {
    expect(hasCurrentAssignment([], TODAY)).toBe(false);
  });
});

describe("companyToday", () => {
  it("uses the Phnom Penh date, which is ahead of UTC", () => {
    expect(companyToday(new Date("2026-12-09T18:30:00Z"))).toBe("2026-12-10");
    expect(companyToday(new Date("2026-12-09T10:00:00Z"))).toBe("2026-12-09");
  });
});
