import { describe, expect, it } from "vitest";
import { chooseElementLinks, elementsIn } from "../element-links";
import { planBoqProgramme, type MasterFact, type PlannerInput, type PlannerLine } from "../boq-programme-planner";
import type { SavedLocation, WbsLevel } from "../../activity-library/location-map";

// The rebar BOQ item of PRJ-2026-004-PC (LIB-REB-001) and its activity links, as on local data 2026-12-16.
const REBAR: Record<string, [string, number]> = {
  beam: ["Beam Reinforcement", 100],
  col: ["Column Reinforcement", 100],
  gb: ["Ground Beam Reinforcement", 30],
  pc: ["Pile Cap Reinforcement", 70],
  ret: ["Retaining Wall Reinforcement", 100],
  shear: ["Shear Wall Reinforcement", 100],
  slabB: ["Slab Bottom Reinforcement", 60],
  slabT: ["Slab Top Reinforcement", 40],
  stair: ["Stair Reinforcement", 100],
};
const rebarLinks = Object.entries(REBAR).map(([masterId, [, sharePct]]) => ({ masterId, sharePct }));
const nameOf = (id: string) => REBAR[id]?.[0] ?? id;
const shares = (text: string, hint?: string) =>
  Object.fromEntries(chooseElementLinks(text, hint, rebarLinks, nameOf).links.map((l) => [l.masterId, Math.round(l.sharePct * 100) / 100]));

describe("elementsIn", () => {
  it("reads specific phrases before generic words", () => {
    expect([...elementsIn("Reinforcement to pile caps and ground beams")].sort()).toEqual(["ground_beam", "pile_cap"]);
    expect([...elementsIn("Reinforcement to B1 beams")]).toEqual(["beam"]);
    expect([...elementsIn("Shear walls and lift/stair cores")]).toEqual(["shear_wall"]);
    expect([...elementsIn("Reinforcement to shear and core walls")]).toEqual(["shear_wall"]);
    expect([...elementsIn("Reinforcement to staircases GF to 7F")]).toEqual(["stair"]);
    expect([...elementsIn("Rebar cut, bend, fix, kg")]).toEqual([]);
  });
});

describe("chooseElementLinks on the PRJ-2026-004-PC rebar lines", () => {
  it("each line feeds only its own element, at 100 % in total", () => {
    expect(shares("Reinforcement to pile caps and ground beams, cut, bent and fixed")).toEqual({ pc: 70, gb: 30 });
    expect(shares("Reinforcement to B1 columns")).toEqual({ col: 100 });
    expect(shares("Reinforcement to B1 beams")).toEqual({ beam: 100 }); // not the ground beams
    expect(shares("Reinforcement to B1 staircase")).toEqual({ stair: 100 });
    expect(shares("Reinforcement to suspended slabs GF to 7F")).toEqual({ slabB: 60, slabT: 40 });
    expect(shares("Reinforcement to shear and core walls")).toEqual({ shear: 100 });
  });

  it("a line naming two elements shares the line between them (scaled to 100 %)", () => {
    expect(shares("Reinforcement to B1 retaining walls and core walls")).toEqual({ ret: 50, shear: 50 });
    expect(shares("Reinforcement to roof slab and beams")).toEqual({ beam: 50, slabB: 30, slabT: 20 });
  });

  it("falls back to the section when the description names no element", () => {
    expect(shares("Y16 high yield bar", "Columns")).toEqual({ col: 100 });
  });

  it("no element anywhere: keeps every link and says so", () => {
    const c = chooseElementLinks("Y16 high yield bar", null, rebarLinks, nameOf);
    expect(c.ambiguous).toBe(true);
    expect(c.links).toHaveLength(rebarLinks.length);
  });

  it("leaves sequential trades that each take the full quantity alone", () => {
    const names: Record<string, string> = { frame: "Window Frame Installation", glaze: "Glazing Installation" };
    const links = [{ masterId: "frame", sharePct: 100 }, { masterId: "glaze", sharePct: 100 }];
    const c = chooseElementLinks("Aluminium window, tinted glass", null, links, (id) => names[id]);
    expect(c).toMatchObject({ ambiguous: false, changed: false });
    expect(c.links.map((l) => l.sharePct)).toEqual([100, 100]);
  });

  it("keeps an element split that already adds up to 100 %", () => {
    const links = [{ masterId: "pc", sharePct: 70 }, { masterId: "gb", sharePct: 30 }];
    expect(chooseElementLinks("Rebar", null, links, nameOf)).toMatchObject({ changed: false, ambiguous: false });
  });
});

describe("planBoqProgramme with a shared rebar item", () => {
  const level: WbsLevel = { id: "n1", wbs_code: "n1", wbs_name: "n1", building_code: "BA" };
  const location: SavedLocation = { building_code: "BA", qs_level_label: "B1", wbs_node_id: "n1", status: "confirmed", split_rule: "none" };
  const master = (name: string): MasterFact => ({
    code: name, visibleCode: null, name, csiDivision: "03", unit: "kg", crewSize: 4, hoursPerDay: 8, minPct: null, maxPct: null,
  });
  const line = (id: string, description: string, qty: number): PlannerLine => ({
    id, source: "contract", qty, amount: qty * 2, workItemId: "reb", building: "BA", level: "B1", itemCode: id, description,
  });
  const input = (lines: PlannerLine[]): PlannerInput => ({
    lines, locations: [location], levels: [level], gfaByNode: new Map(),
    linksByWorkItem: new Map([["reb", rebarLinks.map((l) => ({ ...l, daysPerUnit: null }))]]),
    resourcesByWorkItem: new Map([["reb", [{ resourceId: "r", name: "Steel fixer", kind: "labor", unit: "hr", perUnit: 0.02 }]]]),
    masters: new Map(Object.entries(REBAR).map(([id, [name]]) => [id, master(name)])),
    existingTasks: [], logicRules: [], floorOrder: ["n1"],
  });

  it("maps each line's quantity once, not once per reinforcement activity", () => {
    const p = planBoqProgramme(input([
      line("pc", "Reinforcement to pile caps and ground beams", 51576.32),
      line("col", "Reinforcement to B1 columns", 10000),
    ]));
    const qty = (name: string) => p.tasks.find((t) => t.name === name)?.quantity ?? 0;
    expect(qty("Pile Cap Reinforcement")).toBeCloseTo(36103.42, 2);
    expect(qty("Ground Beam Reinforcement")).toBeCloseTo(15472.9, 2);
    expect(qty("Column Reinforcement")).toBe(10000);
    expect(p.tasks.map((t) => t.name).sort()).toEqual(["Column Reinforcement", "Ground Beam Reinforcement", "Pile Cap Reinforcement"]);
    expect(p.tasks.reduce((s, t) => s + t.quantity, 0)).toBeCloseTo(61576.32, 2); // = the BOQ, was ×7
    expect(p.warnings.some((w) => w.code === "link_ambiguous")).toBe(false);
  });

  it("warns when a line names no element", () => {
    const p = planBoqProgramme(input([line("x", "High yield bar", 100)]));
    expect(p.warnings.map((w) => w.code)).toContain("link_ambiguous");
  });
});

describe("planBoqProgramme with no duration basis (review G15)", () => {
  const level: WbsLevel = { id: "n1", wbs_code: "n1", wbs_name: "n1", building_code: "BA" };
  const location: SavedLocation = { building_code: "BA", qs_level_label: "L01", wbs_node_id: "n1", status: "confirmed", split_rule: "none" };
  const m: MasterFact = { code: "A", visibleCode: null, name: "Block wall", csiDivision: "04", unit: "m2", crewSize: 4, hoursPerDay: 8, minPct: null, maxPct: null };
  const base = (o: Partial<PlannerInput> = {}): PlannerInput => ({
    lines: [{ id: "a", source: "contract", qty: 100, amount: 1000, workItemId: "w1", building: "BA", level: "L01", itemCode: "A", description: "Blockwork" }],
    locations: [location], levels: [level], gfaByNode: new Map(),
    linksByWorkItem: new Map([["w1", [{ masterId: "mA", sharePct: 100, daysPerUnit: null }]]]),
    resourcesByWorkItem: new Map(), masters: new Map([["mA", m]]),
    existingTasks: [], logicRules: [], floorOrder: ["n1"], ...o,
  });
  const existing = { id: "t1", nodeId: "n1", floorNodeId: "n1", masterId: "mA", name: "Block wall", progress: 0, locked: false, sortOrder: 1, durationDays: 12, budgetCost: 0 };

  it("an existing task keeps its duration instead of the 1-day default", () => {
    const p = planBoqProgramme(base({ existingTasks: [existing] }));
    expect(p.tasks[0]).toMatchObject({ action: "update", durationDays: 12, basis: "kept", confidence: "review" });
    expect(p.warnings.find((w) => w.code === "no_labour")?.message).toMatch(/12 days kept/);
  });

  it("a new task still gets the 1-day default", () => {
    const p = planBoqProgramme(base());
    expect(p.tasks[0]).toMatchObject({ action: "create", durationDays: 1, basis: "none", confidence: "low" });
  });

  it("says so when no labour or equipment is readable for any BOQ item", () => {
    expect(planBoqProgramme(base()).warnings.map((w) => w.code)).toContain("no_resources");
    const withLabour = base({ resourcesByWorkItem: new Map([["w1", [{ resourceId: "r", name: "Mason", kind: "labor", unit: "hr", perUnit: 0.5 }]]]) });
    expect(planBoqProgramme(withLabour).warnings.map((w) => w.code)).not.toContain("no_resources");
  });

  it("labour still sets the duration on an existing task", () => {
    const withLabour = base({
      existingTasks: [existing],
      resourcesByWorkItem: new Map([["w1", [{ resourceId: "r", name: "Mason", kind: "labor", unit: "hr", perUnit: 0.64 }]]]),
    });
    expect(planBoqProgramme(withLabour).tasks[0]).toMatchObject({ durationDays: 2, basis: "labour" }); // 64 h / 32 h a day
  });
});
