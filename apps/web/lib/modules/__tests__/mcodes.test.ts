import { describe, expect, it } from "vitest";
import { MODULE_REGISTRY } from "@/lib/modules/registry";
import { MCODES } from "@/lib/modules/types";

// Construction-DCOS master instruction v1.3, section 4: M00-M15 are labels on the
// existing modules (ADR-001). This pins the mapping so a change is deliberate.

describe("module M-codes", () => {
  it("gives every module at least one valid M-code", () => {
    for (const m of MODULE_REGISTRY) {
      expect(m.mcodes.length, m.key).toBeGreaterThan(0);
      for (const c of m.mcodes) expect(Object.keys(MCODES), m.key).toContain(c);
    }
  });

  it("maps modules to M-codes as agreed in ADR-001", () => {
    const map = Object.fromEntries(MODULE_REGISTRY.map((m) => [m.key, m.mcodes]));
    expect(map).toEqual({
      project: ["M04"],
      reporting: ["M03"],
      document_control: ["M13"],
      planning: ["M05"],
      design: ["M06"],
      procurement: ["M07"],
      inventory: ["M07"],
      qs: ["M02", "M08"],
      construction: ["M09", "M10"],
      hr: ["M12"],
      account: ["M11"],
      administration: ["M00"],
    });
  });

  it("leaves only the not-yet-built M-codes unowned", () => {
    const owned = new Set(MODULE_REGISTRY.flatMap((m) => m.mcodes));
    const unowned = Object.keys(MCODES).filter((c) => !owned.has(c as keyof typeof MCODES));
    expect(unowned).toEqual(["M01", "M14", "M15"]);
  });
});
