import { describe, expect, it, vi } from "vitest";

// The service imports the browser Supabase client; the pure rules under test never call it.
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));

import { documentKey, isDuplicateRef, nextRegisterNo, normaliseRef } from "../tender-workstream-service";

describe("normaliseRef / isDuplicateRef", () => {
  it("compares trimmed and case-insensitively", () => {
    expect(normaliseRef("  ad-01 ")).toBe("AD-01");
    expect(isDuplicateRef(["AD-01", "AD-02"], " ad-01")).toBe(true);
    expect(isDuplicateRef(["AD-01"], "AD-03")).toBe(false);
  });

  it("never treats a blank reference as a duplicate", () => {
    expect(isDuplicateRef(["", null], "  ")).toBe(false);
  });
});

describe("nextRegisterNo", () => {
  it("starts at 001", () => {
    expect(nextRegisterNo([], "R")).toBe("R-001");
  });

  it("continues one sequence across risks and opportunities", () => {
    expect(nextRegisterNo(["R-001", "O-002", "R-003"], "O")).toBe("O-004");
  });

  it("follows the highest number, including hand-typed ones", () => {
    expect(nextRegisterNo(["R-001", "RISK 12", null, "TBC"], "R")).toBe("R-013");
  });
});

describe("documentKey", () => {
  it("keys on number and revision, so a new revision is a new entry", () => {
    expect(documentKey(" spec-01", "a")).toBe(documentKey("SPEC-01 ", "A"));
    expect(documentKey("SPEC-01", "A")).not.toBe(documentKey("SPEC-01", "B"));
    expect(documentKey("SPEC-01", null)).toBe(documentKey("SPEC-01", ""));
  });
});
