// TEMPORARY: colour palettes to compare (see palettes.css). Remove once
// one is chosen.
export const PALETTES = [
  { id: "sky", label: "Sky" },
  { id: "ocean", label: "Ocean" },
  { id: "lagoon", label: "Lagoon" },
  { id: "dusk", label: "Dusk" },
  { id: "mist", label: "Mist" },
  { id: "purple", label: "Purple (old)" },
] as const;
export type PaletteId = (typeof PALETTES)[number]["id"];
export const DEFAULT_PALETTE: PaletteId = "sky";
export const isPaletteId = (v: unknown): v is PaletteId =>
  PALETTES.some((p) => p.id === v);
