import { describe, expect, it } from "vitest";
import { TICK_SOUNDS, dropPriming, savedTick, tickSetting, tickUrl } from "./sounds";

// Minimal stand-ins for the Web Audio objects dropPriming uses
const buffer = (length: number, sampleRate = 48_000) => {
  const data = Float32Array.from({ length }, (_, i) => i);
  return {
    length,
    sampleRate,
    numberOfChannels: 1,
    getChannelData: () => data,
  } as unknown as AudioBuffer;
};
const ac = {
  createBuffer: (_channels: number, length: number, sampleRate: number) => buffer(length, sampleRate),
} as unknown as AudioContext;

// Files are padded to 512 past a multiple of 1024 frames. With the encoder's
// 2112 priming frames still in, the decoded length is 576 past one.
const FILE = 1024 * 20 + 512;
const PRIMING = 2112;

describe("dropPriming", () => {
  it("keeps a buffer the browser already trimmed", () => {
    const b = buffer(FILE);
    expect(dropPriming(ac, b)).toBe(b);
  });

  it("cuts the priming frames when they are still there", () => {
    const out = dropPriming(ac, buffer(FILE + PRIMING));
    expect(out.length).toBe(FILE);
    expect(out.getChannelData(0)[0]).toBe(PRIMING);
  });

  it("cuts them when the browser also kept the end padding", () => {
    // Whole AAC frames: a multiple of 1024
    const out = dropPriming(ac, buffer(1024 * 23));
    expect(out.length).toBe(1024 * 23 - PRIMING);
  });

  it("works at another sample rate", () => {
    // Decoded at 44.1 kHz: 23104 frames at 48 kHz are 21227, and the 2112
    // priming frames are 1940
    const out = dropPriming(ac, buffer(21227, 44_100));
    expect(out.length).toBe(21227 - 1940);
  });

  it("allows a few frames of slack just under a whole frame", () => {
    // 1020 past a multiple of 1024 counts as a whole number of frames
    const out = dropPriming(ac, buffer(1024 * 22 + 1020));
    expect(out.length).toBe(1024 * 22 + 1020 - PRIMING);
  });

  it("leaves a buffer no longer than the priming alone", () => {
    const b = buffer(1024);
    expect(dropPriming(ac, b)).toBe(b);
  });
});

describe("tickUrl", () => {
  it("has no file for none", () => {
    expect(tickUrl("none")).toBeNull();
    expect(tickUrl("drop")).toMatch(/sounds\/ticks\/drop\.m4a$/);
  });
});

describe("savedTick", () => {
  it.each(TICK_SOUNDS.map((t) => t.id))("reads back a saved %s", (id) => {
    // Through JSON, as in localStorage, with the voice off and on
    for (const enableSound of [false, true]) {
      const saved = JSON.parse(JSON.stringify({ enableSound, ...tickSetting(id) }));
      expect(savedTick(saved)).toBe(id);
    }
  });

  it.each([
    ["nothing saved", {}, "drop"],
    ["a saved choice, with voice off", { tick: "select", enableSound: false }, "select"],
    ["none, with voice on", { tick: "none", enableSound: true }, "none"],
    ["an unknown sound", { tick: "gong" }, "drop"],
    ["old settings with sound on", { tickSound: "tick", enableSound: true }, "tick"],
    ["old settings with sound off", { tickSound: "drop", enableSound: false }, "none"],
    ["old settings from before tick sounds", { enableSound: true }, "drop"],
  ])("handles %s", (_, saved, expected) => {
    expect(savedTick(saved)).toBe(expected);
  });
});
