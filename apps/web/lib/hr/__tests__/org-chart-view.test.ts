import { describe, expect, it } from "vitest";
import { MAX_ZOOM, MIN_ZOOM, fitView, printScale, withoutFormerStaff, zoomAt } from "../org-chart-view";

describe("zoomAt", () => {
  it("keeps the content under the pointer in place", () => {
    const view = { zoom: 0.5, x: 100, y: 40 };
    const point = { x: 300, y: 200 };
    const next = zoomAt(view, point, 1);
    expect((point.x - next.x) / next.zoom).toBeCloseTo((point.x - view.x) / view.zoom);
    expect((point.y - next.y) / next.zoom).toBeCloseTo((point.y - view.y) / view.zoom);
  });

  it("stays inside the zoom limits", () => {
    const view = { zoom: 1, x: 0, y: 0 };
    expect(zoomAt(view, { x: 0, y: 0 }, 99).zoom).toBe(MAX_ZOOM);
    expect(zoomAt(view, { x: 0, y: 0 }, 0).zoom).toBe(MIN_ZOOM);
  });
});

describe("fitView", () => {
  it("shrinks wide content to the viewport and centres it", () => {
    const view = fitView({ width: 1032, height: 800 }, { width: 2000, height: 600 });
    expect(view.zoom).toBeCloseTo(0.5);
    expect(view.x).toBeCloseTo(16);
  });

  it("never enlarges small content past 100%", () => {
    expect(fitView({ width: 1000, height: 800 }, { width: 200, height: 100 })).toEqual({ zoom: 1, x: 400, y: 16 });
  });

  it("honours a readable minimum, keeping the middle of the chart in view", () => {
    const view = fitView({ width: 1000, height: 600 }, { width: 6000, height: 600 }, 0.5);
    expect(view.zoom).toBe(0.5);
    expect(view.x + (6000 * view.zoom) / 2).toBeCloseTo(500);
  });
});

describe("printScale", () => {
  it("fits the whole chart on the page, however small that makes it", () => {
    expect(printScale({ width: 1500, height: 800 }, { width: 15000, height: 1000 })).toBeCloseTo(0.1);
    expect(printScale({ width: 1500, height: 800 }, { width: 1000, height: 1600 })).toBeCloseTo(0.5);
  });

  it("does not enlarge a small chart", () => {
    expect(printScale({ width: 1500, height: 800 }, { width: 300, height: 200 })).toBe(1);
  });
});

describe("withoutFormerStaff", () => {
  const person = (id: string, status: string, report_to: string | null = null) => ({ id, status, report_to });
  const ids = (people: { id: string }[]) => people.map((p) => p.id);

  it("hides people who have left", () => {
    const people = [person("a", "active"), person("b", "inactive"), person("c", "resigned", "a"), person("d", "probation", "a")];
    expect(ids(withoutFormerStaff(people))).toEqual(["a", "d"]);
  });

  it("keeps a former manager whose team has not been reassigned", () => {
    const people = [person("top", "resigned"), person("mid", "inactive", "top"), person("staff", "active", "mid")];
    expect(ids(withoutFormerStaff(people))).toEqual(["top", "mid", "staff"]);
  });
});
