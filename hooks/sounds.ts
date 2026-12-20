// Recorded sounds, played with Web Audio so they start on time.
// Files live in public/sounds/ and are fetched once, then reused.
import { PhaseType } from '../types';

const BASE = `${import.meta.env.BASE_URL}sounds/`;

export const VOICE_URLS: Record<PhaseType, string> = {
  inhale: `${BASE}voice/inhale.wav`,
  holdIn: `${BASE}voice/hold.wav`,
  exhale: `${BASE}voice/exhale.wav`,
  holdOut: `${BASE}voice/hold.wav`,
};

// Tick sounds the user can pick from in the settings
export const TICK_SOUNDS = [
  { id: 'tick-1', label: 'Tick 1' },
  { id: 'tick-2', label: 'Tick 2' },
  { id: 'tick-3', label: 'Tick 3' },
  { id: 'select', label: 'Select' },
  { id: 'pluck', label: 'Pluck' },
  { id: 'drop', label: 'Drop' },
] as const;
export type TickSound = (typeof TICK_SOUNDS)[number]['id'];
export const isTickSound = (v: unknown): v is TickSound =>
  TICK_SOUNDS.some((t) => t.id === v);
export const DEFAULT_TICK: TickSound = 'tick-2';
export const tickUrl = (name: TickSound) => `${BASE}ticks/${name}.wav`;

type AudioContextCtor = typeof AudioContext;
const getAudioContextClass = (): AudioContextCtor | undefined =>
  window.AudioContext ||
  (window as Window & { webkitAudioContext?: AudioContextCtor }).webkitAudioContext;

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
          .then((b) => {
            readyBuffers.set(url, b);
            return b;
          })
          .catch((e) => {
            console.error('Sound failed to load', e);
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
export const playSound = (url: string, volume = 1): AudioBufferSourceNode | null => {
  const ac = getAudioContext();
  if (!ac) return null;
  if (ac.state !== 'running') resumeAudio(); // e.g. Safari after a screen lock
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
export const preloadSounds = (urls: string[]) => Promise.all(urls.map(loadSound));

/** Play a sound once it has loaded, for previews where a short wait is fine. */
export const previewSound = (url: string, volume = 1) => {
  // Wake the audio now, inside the click: iOS refuses it after an await
  getAudioContext();
  resumeAudio();
  return loadSound(url).then(() => playSound(url, volume));
};
