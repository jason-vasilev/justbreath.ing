import { describe, expect, it } from "vitest";
import { MAX_DURATION, clampDuration, minDuration } from "./constants";

describe("clampDuration", () => {
  it("keeps inhale and exhale between 1 and 60 s", () => {
    expect(clampDuration("inhale", 0)).toBe(1);
    expect(clampDuration("exhale", 0.5)).toBe(1);
    expect(clampDuration("inhale", 4.5)).toBe(4.5);
    expect(clampDuration("exhale", 600)).toBe(MAX_DURATION);
  });

  it("lets a hold be 0, which skips it", () => {
    expect(clampDuration("holdIn", 0)).toBe(0);
    expect(clampDuration("holdOut", -3)).toBe(0);
  });

  it("gives a hold above 0 at least 1 s", () => {
    expect(clampDuration("holdIn", 0.5)).toBe(1);
    expect(clampDuration("holdOut", 7)).toBe(7);
    expect(clampDuration("holdIn", 99)).toBe(MAX_DURATION);
  });
});

describe("minDuration", () => {
  it("is 0 for holds and 1 for inhale and exhale", () => {
    expect(minDuration("holdIn")).toBe(0);
    expect(minDuration("holdOut")).toBe(0);
    expect(minDuration("inhale")).toBe(1);
    expect(minDuration("exhale")).toBe(1);
  });
});
