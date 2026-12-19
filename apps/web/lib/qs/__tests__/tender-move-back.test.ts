import { describe, expect, it } from "vitest";
import { moveBackPermission, moveBackTargets } from "@/lib/qs/tender-lifecycle";

describe("moving a tender back", () => {
  it("offers every earlier stage before Internal Review", () => {
    expect(moveBackTargets("tendering")).toEqual(["opportunity", "review", "go_no_go"]);
    expect(moveBackTargets("review")).toEqual(["opportunity"]);
    expect(moveBackTargets("opportunity")).toEqual([]);
  });

  it("leaves bid approval, submitted and finished tenders to their own rules", () => {
    for (const s of ["internal_review", "approval", "submitted", "awaiting_result", "awarded", "unsuccessful", "closed"] as const) {
      expect(moveBackTargets(s)).toEqual([]);
    }
  });

  it("needs the Go / No-Go right to withdraw a Go", () => {
    expect(moveBackPermission("tendering")).toEqual({ action: "tender_go_no_go", field: "approve" });
    expect(moveBackPermission("go_no_go")).toEqual({ action: "tender_lifecycle", field: "submit" });
  });
});
