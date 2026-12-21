// Pure helpers for the saved settings and the panel width, kept apart from
// App.tsx so the tests can run them without a browser.
import { Protocol } from "./types";
import { PHASE_ORDER, clampDuration } from "./constants";

// Left panel width limits, in percent
export const MIN_LEFT_W = 20;
export const MAX_LEFT_W = 80;
// The settings panel never gets narrower than this on desktop, so its
// cards and switches keep their text on one line. Keep in step with the
// width of .app__mn in index.css.
export const SIDEBAR_MIN_REM = 24;

/**
 * Widest the left panel can be in a window this wide, in percent. Never
 * under the minimum: below about 480px the settings panel's 24rem leaves no
 * room, but that is the phone layout, where this width is not used.
 */
export const leftWidthMax = (windowPx: number, remPx: number) => {
  const fit = 100 - ((SIDEBAR_MIN_REM * remPx) / windowPx) * 100;
  return Math.max(MIN_LEFT_W, Math.min(MAX_LEFT_W, fit));
};

/** Fit a width into [MIN_LEFT_W, max]; the minimum wins. */
export const fitLeftWidth = (w: number, max: number) =>
  Math.max(MIN_LEFT_W, Math.min(max, w));

export type Durations = Protocol["durations"];

/**
 * Accepts only an object with all four phases, each a finite number. Values
 * out of range, such as from an older version, are fitted into it.
 */
export const parseDurations = (value: unknown): Durations | null => {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const durations = {} as Durations;
  for (const key of PHASE_ORDER) {
    const v = raw[key];
    if (typeof v !== "number" || !Number.isFinite(v)) return null;
    durations[key] = clampDuration(key, v);
  }
  return durations;
};
