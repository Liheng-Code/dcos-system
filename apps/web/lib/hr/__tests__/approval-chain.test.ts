import { describe, expect, it } from "vitest";
import { HR_LABEL, LINE_MANAGER_LABEL, MANUAL_LABEL, describeChain, type ChainPerson, type ChainRow } from "../approval-chain";

// Which people are chosen is tested in the database: supabase/tests/hr_approval_chain.test.sql.
const people = new Map<string, ChainPerson>(
  ["manager", "hr"].map((id) => [id, { id, full_name: `Person ${id}`, email: `${id}@example.test` }]),
);
const row = (patch: Partial<ChainRow>): ChainRow => ({
  first_approver: null,
  final_approver: null,
  no_approval: false,
  is_manual: false,
  ...patch,
});

describe("describeChain", () => {
  it("names the line manager and then HR", () => {
    const chain = describeChain(row({ first_approver: "manager", final_approver: "hr" }), "manager", people);
    expect(chain.firstApprover).toMatchObject({ full_name: "Person manager", roleLabel: LINE_MANAGER_LABEL });
    expect(chain.finalApprover).toMatchObject({ full_name: "Person hr", roleLabel: HR_LABEL });
  });

  it("labels HR as the only step when there is no line manager", () => {
    expect(describeChain(row({ first_approver: "hr" }), null, people).firstApprover?.roleLabel).toBe(HR_LABEL);
  });

  it("keeps the line manager label when there is no second step", () => {
    const chain = describeChain(row({ first_approver: "manager" }), "manager", people);
    expect(chain.firstApprover?.roleLabel).toBe(LINE_MANAGER_LABEL);
    expect(chain.finalApprover).toBeNull();
  });

  it("marks a manual assignment", () => {
    const chain = describeChain(row({ first_approver: "manager", is_manual: true }), null, people);
    expect(chain.source).toBe("manual");
    expect(chain.firstApprover?.roleLabel).toBe(MANUAL_LABEL);
  });

  it("needs no approver at the top of the chart", () => {
    const chain = describeChain(row({ no_approval: true }), null, people);
    expect(chain).toMatchObject({ isExcluded: true, firstApprover: null, finalApprover: null });
  });
});
