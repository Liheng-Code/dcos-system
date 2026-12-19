import { describe, expect, it } from "vitest";
import { autoOwner, canOwnWork, matchEmptyOwners, suggestedOwners, type TenderPerson } from "@/lib/project/projects/tender-team-match";

const person = (id: string, code: string | null, more: Partial<TenderPerson> = {}): TenderPerson => ({
  id, full_name: id, status: "active", account_status: "ACTIVE",
  position: code ? { position_code: code, position_name: code } : null, ...more,
});
const staff = [person("pm", "PMO-PM"), person("qsm", "QS-MGR"), person("qs", "QS-QS"), person("admin", null)];

describe("autoOwner", () => {
  it("picks the holder of the position, and the project manager while it is vacant", () => {
    expect(autoOwner("qs_tendering", staff)?.id).toBe("qsm");
    expect(autoOwner("planning", staff)?.id).toBe("pm");
    expect(autoOwner("planning", [...staff, person("pln", "PLN-MGR")])?.id).toBe("pln");
  });

  it("leaves it to the user when several hold the position, or nobody fits", () => {
    expect(autoOwner("qs_tendering", [...staff, person("qsm2", "QS-MGR")])).toBeNull();
    expect(autoOwner("technical_arc", staff)).toBeNull();
    expect(autoOwner("technical_bim", staff)).toBeNull();
    expect(autoOwner("hse_qaqc", staff)).toBeNull();
  });

  it("skips people who left or cannot sign in", () => {
    expect(canOwnWork(person("x", null, { status: "resigned" }))).toBe(false);
    expect(canOwnWork(person("x", null, { account_status: "DISABLED" }))).toBe(false);
    expect(autoOwner("qs_tendering", [person("old", "QS-MGR", { status: "resigned" }), person("new", "QS-MGR")])?.id).toBe("new");
  });
});

it("suggests the best fit first", () => {
  expect(suggestedOwners("qs_tendering", staff).map((p) => p.id)).toEqual(["qsm", "qs"]);
  expect(suggestedOwners("technical_bim", staff)).toEqual([]);
});

it("matches only required workstreams without an owner", () => {
  const row = (id: string, code: "qs_tendering" | "planning" | "commercial" | "risk", required = true, owner_id: string | null = null) => ({ id, code, required, owner_id });
  expect([...matchEmptyOwners([row("a", "qs_tendering"), row("b", "planning", true, "x"), row("c", "commercial", false), row("d", "risk")], staff)])
    .toEqual([["a", "qsm"], ["d", "pm"]]);
});
