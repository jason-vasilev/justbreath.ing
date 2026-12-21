import { PhaseType, Protocol } from "./types";

// Upper limit, in seconds, for any single phase duration
export const MAX_DURATION = 60;
// Shortest phase, in seconds, for the custom protocol. A hold may also be 0,
// which skips it.
export const MIN_DURATION = 1;

const isHold = (phase: PhaseType) => phase === "holdIn" || phase === "holdOut";

/** Lowest value a custom phase accepts: 0 for a hold, else MIN_DURATION. */
export const minDuration = (phase: PhaseType) => (isHold(phase) ? 0 : MIN_DURATION);

/** Fit a custom phase duration into the allowed range. */
export const clampDuration = (phase: PhaseType, value: number) => {
  if (isHold(phase) && value <= 0) return 0;
  return Math.min(MAX_DURATION, Math.max(MIN_DURATION, value));
};

export const PROTOCOLS: Protocol[] = [
  {
    id: "box-breathing",
    name: "Box Breathing",
    description: "Stress reduction and focus. Used by Navy SEALs.",
    durations: { inhale: 4, holdIn: 4, exhale: 4, holdOut: 4 },
    resources: [
      {
        title: "The physiological effects of slow breathing",
        type: "paper",
        url: "https://pubmed.ncbi.nlm.nih.gov/29204548/",
      },
      {
        title: "Box Breathing Technique Visual",
        type: "video",
        url: "https://www.youtube.com/results?search_query=box+breathing",
      },
    ],
  },
  {
    id: "4-7-8",
    name: "Relaxation",
    description: "Promotes sleep and reduces anxiety. Based on Pranayama.",
    durations: { inhale: 4, holdIn: 7, exhale: 8, holdOut: 0 },
    resources: [
      {
        title: "Dr. Andrew Weil on 4-7-8",
        type: "video",
        url: "https://www.drweil.com/videos-features/videos/breathing-exercises-4-7-8-breath/",
      },
    ],
  },
  {
    id: "coherent",
    name: "Coherent Breathing",
    description: "Balances autonomic nervous system. ~5-6 breaths per minute.",
    durations: { inhale: 6, holdIn: 0, exhale: 6, holdOut: 0 },
    resources: [
      {
        title: "Resonance Frequency Breathing",
        type: "paper",
        url: "https://www.ncbi.nlm.nih.gov/pmc/articles/PMC5575449/",
      },
    ],
  },
  {
    id: "wim-hof-style",
    name: "Power Breathing",
    description:
      "Based on Wim Hof Method style (simplified). Increases oxygen tolerance.",
    durations: { inhale: 4, holdIn: 0, exhale: 1, holdOut: 0 }, // Simplified for loop
    resources: [
      {
        title: "Wim Hof Method Explained",
        type: "video",
        url: "https://www.wimhofmethod.com/breathing-exercises",
      },
    ],
  },
  {
    id: "custom",
    name: "Custom",
    description: "Set your own timing for each phase.",
    durations: { inhale: 5, holdIn: 0, exhale: 5, holdOut: 0 },
    resources: [],
  },
];

export const PHASE_ORDER: readonly PhaseType[] = [
  "inhale",
  "holdIn",
  "exhale",
  "holdOut",
];

export const PHASE_LABELS: Record<PhaseType, string> = {
  inhale: "Inhale",
  holdIn: "Hold",
  exhale: "Exhale",
  holdOut: "Hold",
};

// Colour of each phase: the lungs, their glow and the dots in the phase
// list. One turn round the colour wheel per breath: cool blue air comes in,
// turns violet while held, leaves as warm coral, and passes through mint
// back to blue. Each keeps the dark timer text above 4.5:1.
export const PHASE_COLORS: Record<PhaseType, string> = {
  inhale: "#60a5fa",
  holdIn: "#9ba9fb",
  exhale: "#fb8a72",
  holdOut: "#6ee7b7",
};
