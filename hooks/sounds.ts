// Recorded sounds, played with Web Audio so they start on time.
// Files live in public/sounds/ and are fetched once, then reused.
import { PhaseType } from "../types";

const BASE = `${import.meta.env.BASE_URL}sounds/`;

export const VOICE_URLS: Record<PhaseType, string> = {
  inhale: `${BASE}voice/inhale.m4a`,
  holdIn: `${BASE}voice/hold.m4a`,
  exhale: `${BASE}voice/exhale.m4a`,
  holdOut: `${BASE}voice/hold.m4a`,
};

// Tick sounds the user can pick from in the settings
export const TICK_SOUNDS = [
  { id: "none", label: "None" },
  { id: "tick", label: "Tick" },
  { id: "select", label: "Select" },
  { id: "drop", label: "Drop" },
] as const;
export type TickSound = (typeof TICK_SOUNDS)[number]["id"];
export const isTickSound = (v: unknown): v is TickSound =>
  TICK_SOUNDS.some((t) => t.id === v);
export const DEFAULT_TICK: TickSound = "drop";
/** The file of a tick sound, or null for "none", which has no file. */
export const tickUrl = (name: TickSound): string | null =>
  name === "none" ? null : `${BASE}ticks/${name}.m4a`;

/** The tick choice as saved; savedTick reads it back. */
export const tickSetting = (tick: TickSound) => ({ tick });

/**
 * The tick sound to start with. Older versions saved it as `tickSound` and
 * played it only while `enableSound` was on, so people who had sound off
 * get "none": they keep their silence.
 */
export const savedTick = (saved: Record<string, unknown>): TickSound => {
  if (isTickSound(saved.tick)) return saved.tick;
  if (saved.enableSound === false) return "none";
  return isTickSound(saved.tickSound) ? saved.tickSound : DEFAULT_TICK;
};

type AudioContextCtor = typeof AudioContext;
const getAudioContextClass = (): AudioContextCtor | undefined =>
  window.AudioContext ||
  (window as Window & { webkitAudioContext?: AudioContextCtor })
    .webkitAudioContext;

let ctx: AudioContext | null = null;
// Loads in progress or done, so each file is fetched once
const loads = new Map<string, Promise<AudioBuffer | null>>();
// Decoded buffers, for playing without waiting on a promise
const readyBuffers = new Map<string, AudioBuffer>();
// Wait this long before fetching a failed file again, so a missing file
// is not requested on every tick
const RETRY_AFTER_MS = 10_000;

/** The shared audio context, created on first use (null if unsupported). */
export const getAudioContext = (): AudioContext | null => {
  if (!ctx) {
    const Ctor = getAudioContextClass();
    ctx = Ctor ? new Ctor() : null;
  }
  return ctx;
};

// Resume and suspend are called without checking `state`: Safari and
// Firefox update it late, so a check can skip a needed call. The browser
// runs these calls in order, so the last one wins.

/** Wake the audio device. Call it inside a click or key press on iOS. */
export const resumeAudio = () => {
  if (ctx) ctx.resume().catch(() => {});
};

/** Let the audio device sleep while nothing plays, to save battery. */
export const suspendAudio = () => {
  if (ctx) ctx.suspend().catch(() => {});
};

// The files are AAC at 48 kHz. The encoder puts 2112 silent "priming"
// frames at the start. Most browsers cut them; one that does not would
// play every cue 44 ms late. Each file's real length is 512 past a
// multiple of 1024 frames. If the decoded length is a multiple of 1024
// (nothing cut) or 576 past one (only the end cut), cut the priming here.
// See README "Sound files" for how the files are made to that length.
const FILE_RATE = 48_000;
const PRIMING = 2112;
// Resampling to the context's rate can shift the length by a few frames
const SLACK = 8;
const near = (a: number, b: number) => Math.abs(a - b) < SLACK;
export const dropPriming = (ac: AudioContext, b: AudioBuffer): AudioBuffer => {
  const rate = b.sampleRate / FILE_RATE;
  const r = Math.round(b.length / rate) % 1024;
  const primingLeft = near(r, 0) || near(r, 1024) || near(r, 576);
  const skip = Math.round(PRIMING * rate);
  if (!primingLeft || b.length <= skip) return b;
  const out = ac.createBuffer(
    b.numberOfChannels,
    b.length - skip,
    b.sampleRate,
  );
  for (let c = 0; c < b.numberOfChannels; c++)
    out.getChannelData(c).set(b.getChannelData(c).subarray(skip));
  return out;
};

/** Fetch and decode a file once. Resolves to null if it fails. */
export const loadSound = (url: string): Promise<AudioBuffer | null> => {
  let p = loads.get(url);
  if (!p) {
    const ac = getAudioContext();
    p = !ac
      ? Promise.resolve(null)
      : fetch(url)
          .then((r) => {
            if (!r.ok) throw new Error(`${r.status} ${url}`);
            return r.arrayBuffer();
          })
          .then((data) => ac.decodeAudioData(data))
          .then((b) => dropPriming(ac, b))
          .then((b) => {
            readyBuffers.set(url, b);
            return b;
          })
          .catch((e) => {
            console.error("Sound failed to load", e);
            setTimeout(() => loads.delete(url), RETRY_AFTER_MS);
            return null;
          });
    loads.set(url, p);
  }
  return p;
};

/**
 * Play a sound now if it is loaded; otherwise load it and skip this time,
 * since a late cue is worse than none. Returns the source so it can be stopped.
 */
export const playSound = (
  url: string,
  volume = 1,
): AudioBufferSourceNode | null => {
  const ac = getAudioContext();
  if (!ac) return null;
  if (ac.state !== "running") resumeAudio(); // e.g. Safari after a screen lock
  const ready = readyBuffers.get(url);
  if (!ready) {
    loadSound(url);
    return null;
  }
  const src = ac.createBufferSource();
  const gain = ac.createGain();
  gain.gain.value = volume;
  src.buffer = ready;
  src.connect(gain).connect(ac.destination);
  src.start();
  return src;
};

/** Load sounds ahead of time so the first cue is not skipped. */
export const preloadSounds = (urls: string[]) =>
  Promise.all(urls.map(loadSound));

/** Play a sound once it has loaded, for previews where a short wait is fine. */
export const previewSound = (url: string, volume = 1) => {
  // Wake the audio now, inside the click: iOS refuses it after an await
  getAudioContext();
  resumeAudio();
  return loadSound(url).then(() => playSound(url, volume));
};
