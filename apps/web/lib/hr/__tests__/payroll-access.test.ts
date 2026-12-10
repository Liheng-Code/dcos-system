import { describe, expect, it } from "vitest";
import { canTransition, canViewPayrollAdmin, dutiesToAct, transitionOwner, NO_PAYROLL_ACCESS } from "../payroll-access";

const hr = { ...NO_PAYROLL_ACCESS, manage: true };
const finance = { ...NO_PAYROLL_ACCESS, finance: true };
const director = { ...NO_PAYROLL_ACCESS, approve: true };

describe("payroll duties", () => {
  it("gives each forward step to its own role", () => {
    const steps: [string, string, typeof hr][] = [
      ["calculated", "hr_reviewed", hr],
      ["hr_reviewed", "finance_verified", finance],
      ["finance_verified", "director_approved", director],
      ["locked", "exported", finance],
      ["exported", "paid", finance],
    ];
    for (const [from, to, owner] of steps) {
      for (const access of [hr, finance, director]) {
        expect(canTransition(access, from, to)).toBe(access === owner);
      }
    }
  });

  it("does not allow skipping a step", () => {
    for (const access of [hr, finance, director]) {
      expect(canTransition(access, "calculated", "paid")).toBe(false);
      expect(canTransition(access, "open", "processing")).toBe(false);
    }
  });

  it("names who a step is waiting for", () => {
    expect(transitionOwner("hr_reviewed", "finance_verified")).toBe("Finance Manager");
    expect(transitionOwner("director_approved", "locked")).toBe("HR Manager or General Manager or Managing Director");
  });

  it("knows who acts next", () => {
    expect(dutiesToAct("hr_reviewed")).toEqual(["finance"]);
    expect(dutiesToAct("finance_verified")).toEqual(["approve"]);
    expect(dutiesToAct("calculated")).toEqual(["manage"]);
    expect(dutiesToAct("paid")).toEqual([]);
  });

  it("lets any payroll duty view, and nobody else", () => {
    expect(canViewPayrollAdmin(finance)).toBe(true);
    expect(canViewPayrollAdmin(NO_PAYROLL_ACCESS)).toBe(false);
  });
});
