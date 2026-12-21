import { describe, expect, it } from "vitest";
import {
  MAX_LEFT_W,
  MIN_LEFT_W,
  fitLeftWidth,
  leftWidthMax,
  parseDurations,
} from "./settings";

describe("parseDurations", () => {
  it("accepts all four phases", () => {
    expect(parseDurations({ inhale: 4, holdIn: 7, exhale: 8, holdOut: 0 })).toEqual({
      inhale: 4,
      holdIn: 7,
      exhale: 8,
      holdOut: 0,
    });
  });

  it("fits values saved by an older version into range", () => {
    expect(parseDurations({ inhale: 0, holdIn: 0.5, exhale: 120, holdOut: -1 })).toEqual({
      inhale: 1,
      holdIn: 1,
      exhale: 60,
      holdOut: 0,
    });
  });

  it.each([
    ["nothing", undefined],
    ["a string", "4-4-4-4"],
    ["a missing phase", { inhale: 4, holdIn: 4, exhale: 4 }],
    ["text for a number", { inhale: "4", holdIn: 4, exhale: 4, holdOut: 4 }],
    ["NaN", { inhale: NaN, holdIn: 4, exhale: 4, holdOut: 4 }],
    ["Infinity", { inhale: 4, holdIn: Infinity, exhale: 4, holdOut: 4 }],
  ])("rejects %s", (_, value) => {
    expect(parseDurations(value)).toBeNull();
  });
});

describe("leftWidthMax", () => {
  it("leaves 24rem for the settings panel", () => {
    // 1600px window, 16px rem: 384px is 24% of it
    expect(leftWidthMax(1600, 16)).toBeCloseTo(76);
  });

  it("is never above the maximum", () => {
    expect(leftWidthMax(4000, 16)).toBe(MAX_LEFT_W);
  });

  it("is never under the minimum, even in a tiny window", () => {
    expect(leftWidthMax(400, 16)).toBe(MIN_LEFT_W);
  });
});

describe("fitLeftWidth", () => {
  it("keeps a width inside the range", () => {
    expect(fitLeftWidth(50, 70)).toBe(50);
    expect(fitLeftWidth(90, 70)).toBe(70);
    expect(fitLeftWidth(5, 70)).toBe(MIN_LEFT_W);
  });

  it("lets the minimum win when the maximum is below it", () => {
    expect(fitLeftWidth(50, 10)).toBe(MIN_LEFT_W);
  });
});
