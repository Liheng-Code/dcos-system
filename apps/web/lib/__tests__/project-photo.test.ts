import { describe, expect, it } from "vitest";
import { frameRect, maxZoom } from "@/lib/project/projects/project-photo";

const centred = { zoom: 1, x: 0.5, y: 0.5 };

describe("frameRect", () => {
  it("takes the largest 16:9 part of wide, square and tall photos", () => {
    expect(frameRect(1600, 900, centred)).toEqual({ x: 0, y: 0, width: 1600, height: 900 });
    expect(frameRect(3200, 900, centred)).toEqual({ x: 800, y: 0, width: 1600, height: 900 });
    expect(frameRect(1600, 1600, centred)).toEqual({ x: 0, y: 350, width: 1600, height: 900 });
  });

  it("never leaves the photo, however far it is moved", () => {
    expect(frameRect(1600, 1600, { zoom: 1, x: -5, y: -5 })).toMatchObject({ x: 0, y: 0 });
    expect(frameRect(1600, 1600, { zoom: 2, x: 5, y: 5 })).toEqual({ x: 800, y: 1150, width: 800, height: 450 });
  });
});

describe("photo size", () => {
  it("frames photos smaller than the card", () => {
    expect(frameRect(572, 603, centred)).toEqual({ x: 0, y: 140.625, width: 572, height: 321.75 });
    expect(maxZoom(572, 603)).toBe(1);
  });

  it("stops zooming before the photo gets blurry", () => {
    expect(maxZoom(1280, 720)).toBe(2);
    expect(maxZoom(640, 360)).toBe(1);
    expect(maxZoom(8000, 4500)).toBe(3);
  });
});
