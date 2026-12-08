import { describe, expect, it, vi } from "vitest";

// qs-service imports the browser Supabase client; the pure rules under test never call it.
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));

import { isBaselineLine, summariseCommercialTotals } from "../qs-service";

describe("isBaselineLine", () => {
  it("counts approved and locked lines only", () => {
    expect(isBaselineLine("approved")).toBe(true);
    expect(isBaselineLine("locked")).toBe(true);
    expect(isBaselineLine("draft")).toBe(false);
    expect(isBaselineLine("revised")).toBe(false);
    expect(isBaselineLine(null)).toBe(false);
    expect(isBaselineLine(undefined)).toBe(false);
  });
});

describe("summariseCommercialTotals", () => {
  const vos = [
    { status: "approved", total_amount: 100 },
    { status: "implemented", total_amount: 50 },
    { status: "submitted", total_amount: 999 },
  ] as Parameters<typeof summariseCommercialTotals>[0];
  const claims = [
    { status: "certified", certified_amount: 80, current_payment_due: 90 },
    { status: "paid", certified_amount: null, current_payment_due: 40 },
    { status: "submitted", certified_amount: null, current_payment_due: 30 },
  ] as Parameters<typeof summariseCommercialTotals>[1];

  it("counts approved and implemented variations", () => {
    const t = summariseCommercialTotals(vos, []);
    expect(t.approvedVoCount).toBe(2);
    expect(t.approvedVoValue).toBe(150);
  });

  it("uses the certified amount, falling back to payment due", () => {
    const t = summariseCommercialTotals([], claims);
    expect(t.certifiedClaimCount).toBe(2);
    expect(t.certifiedClaimValue).toBe(120);
  });

  it("sums payment due across all claims as the claimed value", () => {
    expect(summariseCommercialTotals([], claims).claimedValue).toBe(160);
  });
});
