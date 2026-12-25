import { useState, useEffect, useLayoutEffect, useRef, useCallback } from 'preact/hooks';
import { Protocol, PhaseType } from '../types';
import { PHASE_ORDER } from '../constants';
import { VOICE_URLS, TickSound, DEFAULT_TICK, tickUrl, playSound, preloadSounds, getAudioContext, resumeAudio, suspendAudio } from './sounds';

interface UseBreathTimerProps {
  durations: Protocol['durations'];
  isLooping: boolean;
  // Voice cues only; ticks follow tickSound
  enableSound?: boolean;
  enableVibration?: boolean;
  // The tick sound chosen in the settings; "none" is silent
  tickSound?: TickSound;
}

// 'finished': a non-looping session completed; toggle() starts a fresh session.
export type TimerStatus = 'idle' | 'running' | 'paused' | 'finished';

/**
 * Whether this device can vibrate from a web page. Only Chrome-based browsers
 * on Android can: Safari and every iPhone browser have no Vibration API, and
 * desktop Chrome has the API but no motor, hence the touch-screen check.
 */
export const CAN_VIBRATE =
  typeof navigator !== 'undefined' &&
  typeof navigator.vibrate === 'function' &&
  !!window.matchMedia &&
  window.matchMedia('(pointer: coarse)').matches;

// A firm pulse marks a new phase; a light tap marks each second
const PHASE_PULSE_MS = 100;
const SECOND_TAP_MS = 25;
const vibrate = (ms: number) => {
  if (CAN_VIBRATE) navigator.vibrate(ms);
};

/** One phase pulse, so turning the setting on shows what it feels like. */
export const sampleVibration = () => vibrate(PHASE_PULSE_MS);

const getNextPhase = (current: PhaseType): PhaseType =>
  PHASE_ORDER[(PHASE_ORDER.indexOf(current) + 1) % PHASE_ORDER.length];

// Timing lives in refs; component state only changes on phase/second boundaries and start/pause/reset.
export const useBreathTimer = ({ durations, isLooping, enableSound, enableVibration, tickSound = DEFAULT_TICK }: UseBreathTimerProps) => {
  const [status, setStatus] = useState<TimerStatus>('idle');
  const [phase, setPhase] = useState<PhaseType>('inhale');
  const [secondsRemaining, setSecondsRemaining] = useState(durations.inhale);
  // Increments on every phase entry so consumers can restart per-phase
  // animations even when the same phase repeats (e.g. only inhale is non-zero).
  const [phaseKey, setPhaseKey] = useState(0);
  // Full cycles completed in the current session
  const [cycles, setCycles] = useState(0);

  // Loop/timing state
  const statusRef = useRef<TimerStatus>('idle');
  const phaseRef = useRef<PhaseType>('inhale');
  const phaseStartRef = useRef(0);              // performance.now() when the current phase started (shifted by pauses)
  const pausedAtRef = useRef<number | null>(null);
  const lastSecondsRef = useRef<number>(durations.inhale);

  // The voice cue that is playing, so pause and reset can cut it off
  const voiceRef = useRef<AudioBufferSourceNode | null>(null);

  // Latest props, read inside the loop to avoid stale closures
  const durationsRef = useRef(durations);
  const isLoopingRef = useRef(isLooping);
  const enableSoundRef = useRef(enableSound);
  const enableVibrationRef = useRef(enableVibration);
  const tickSoundRef = useRef(tickSound);
  useLayoutEffect(() => {
    durationsRef.current = durations;
    isLoopingRef.current = isLooping;
    enableSoundRef.current = enableSound;
    enableVibrationRef.current = enableVibration;
    tickSoundRef.current = tickSound;
  });

  // Load the sounds as soon as they are switched on, so the first cue plays
  useEffect(() => {
    if (enableSound) preloadSounds([...new Set(Object.values(VOICE_URLS))]);
  }, [enableSound]);
  useEffect(() => {
    const url = tickUrl(tickSound);
    if (url) preloadSounds([url]);
  }, [tickSound]);

  const stopVoice = useCallback(() => {
    try {
      voiceRef.current?.stop();
    } catch {
      // already stopped
    }
    voiceRef.current = null;
  }, []);

  // Stop a cue that is still playing when the timer unmounts
  useEffect(() => stopVoice, [stopVoice]);

  const playTickSound = useCallback(() => {
    const url = tickUrl(tickSoundRef.current);
    if (url) playSound(url);
  }, []);

  // Marks each second with a tick sound, a vibration, or both
  const playTick = useCallback(() => {
    playTickSound();
    if (enableVibrationRef.current) vibrate(SECOND_TAP_MS);
  }, [playTickSound]);

  // Marks the start of a phase: the voice names it, or a tick if the voice is off
  const playPhaseCue = useCallback((p: PhaseType) => {
    if (!enableSoundRef.current) {
      playTickSound();
      return;
    }
    stopVoice();
    voiceRef.current = playSound(VOICE_URLS[p]);
  }, [stopVoice, playTickSound]);

  const getDurationMs = useCallback((p: PhaseType) => durationsRef.current[p] * 1000, []);

  const updateStatus = useCallback((next: TimerStatus) => {
    statusRef.current = next;
    setStatus(next);
  }, []);

  /** Milliseconds elapsed in the current phase (frozen while paused, 0 when idle/finished). */
  const getPhaseElapsedMs = useCallback(() => {
    const s = statusRef.current;
    if (s === 'running') return Math.max(0, performance.now() - phaseStartRef.current);
    if (s === 'paused' && pausedAtRef.current !== null) {
      return Math.max(0, pausedAtRef.current - phaseStartRef.current);
    }
    return 0;
  }, []);

  const enterPhase = useCallback((next: PhaseType, now: number) => {
    const seconds = Math.ceil(getDurationMs(next) / 1000);
    phaseRef.current = next;
    phaseStartRef.current = now;
    lastSecondsRef.current = seconds; // the phase cue marks the start, so don't tick again
    setPhase(next);
    setSecondsRemaining(seconds);
    setPhaseKey(k => k + 1);
    playPhaseCue(next);
    if (enableVibrationRef.current) vibrate(PHASE_PULSE_MS);
  }, [getDurationMs, playPhaseCue]);

  // Return the timer to the idle-looking start position with the given status.
  const rewind = useCallback((next: 'idle' | 'finished') => {
    phaseRef.current = 'inhale';
    phaseStartRef.current = 0;
    pausedAtRef.current = null;
    lastSecondsRef.current = durationsRef.current.inhale;
    updateStatus(next);
    setPhase('inhale');
    setSecondsRemaining(durationsRef.current.inhale);
    suspendAudio();
  }, [updateStatus]);

  /** Advance the clock to `now`. Returns false when the session has stopped. */
  const step = useCallback((now: number): boolean => {
    const current = phaseRef.current;
    const duration = getDurationMs(current);
    const elapsed = now - phaseStartRef.current;

    // Transition: time is up (a 0-second phase is skipped instantly)
    if (elapsed >= duration) {
      let next = current;
      for (let i = 0; i < PHASE_ORDER.length; i++) {
        next = getNextPhase(next);

        // Cycle boundary
        if (next === 'inhale') {
          setCycles(c => c + 1);
          if (!isLoopingRef.current) {
            rewind('finished');
            return false;
          }
        }

        if (getDurationMs(next) > 0) {
          enterPhase(next, now);
          return true;
        }
      }
      // Every phase is 0 seconds: nothing to run
      rewind('finished');
      return false;
    }

    // Normal frame: only touch component state when the displayed second changes
    const currentSeconds = Math.ceil((duration - elapsed) / 1000);
    if (currentSeconds !== lastSecondsRef.current) {
      const maxSeconds = Math.ceil(duration / 1000);
      setSecondsRemaining(currentSeconds);
      // Tick if not at the very start (the phase cue handles start) and not at the end
      if (currentSeconds > 0 && currentSeconds < maxSeconds) {
        playTick();
      }
      lastSecondsRef.current = currentSeconds;
    }
    return true;
  }, [getDurationMs, enterPhase, rewind, playTick]);

  // The frame loop runs only while status is 'running'. Effect cleanup cancels
  // it on pause/reset/finish/unmount.
  useEffect(() => {
    if (status !== 'running') return;
    let frameId = 0;
    const frame = () => {
      if (statusRef.current !== 'running') return;
      if (step(performance.now())) {
        frameId = requestAnimationFrame(frame);
      }
    };
    frameId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(frameId);
  }, [status, step]);

  const reset = useCallback(() => {
    rewind('idle');
    setCycles(0);
    stopVoice();
  }, [rewind, stopVoice]);

  const toggle = useCallback(() => {
    const now = performance.now();
    const s = statusRef.current;

    if (s === 'running') {
      // Pause
      pausedAtRef.current = now;
      updateStatus('paused');
      stopVoice();
      suspendAudio();
      return;
    }

    // Browsers only allow audio to start from a user action, such as this one
    getAudioContext();
    resumeAudio();

    if (s === 'paused') {
      // Resume: shift the phase start by the time spent paused
      if (pausedAtRef.current !== null) {
        phaseStartRef.current += now - pausedAtRef.current;
      }
      pausedAtRef.current = null;
      updateStatus('running');
      return;
    }

    // Fresh start (from idle or finished): begin at the first non-zero phase
    const first = PHASE_ORDER.find(p => getDurationMs(p) > 0);
    if (!first) return; // every phase is 0 seconds
    pausedAtRef.current = null;
    setCycles(0);
    enterPhase(first, now);
    updateStatus('running');
  }, [updateStatus, getDurationMs, enterPhase, stopVoice]);

  // Update the idle seconds display when durations change while stopped
  useEffect(() => {
    if (statusRef.current === 'idle' || statusRef.current === 'finished') {
        setSecondsRemaining(durations.inhale);
        lastSecondsRef.current = durations.inhale;
    }
  }, [durations]);

  return {
    status,
    isActive: status === 'running',
    phase,
    phaseKey,
    phaseDurationMs: durations[phase] * 1000,
    getPhaseElapsedMs,
    secondsRemaining,
    cycles,
    toggle,
    reset
  };
};
