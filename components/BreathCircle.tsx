import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import { PhaseType } from '../types';
import { PHASE_COLORS, PHASE_LABELS } from '../constants';
import { TimerStatus } from '../hooks/useBreathTimer';

interface BreathCircleProps {
  phase: PhaseType;
  /** Changes on every phase entry; restarts the lung animation. */
  phaseKey: number;
  /** Length of the current phase in milliseconds. */
  phaseDurationMs: number;
  status: TimerStatus;
  /** Time already spent in the current phase; used to sync the animation on start, pause and resume. */
  getPhaseElapsedMs: () => number;
  seconds: number;
  isActive: boolean;
  onClick: () => void;
}

// Full lungs, as a scale of empty ones. The diaphragm pulls the base down
// and the ribs lift the sides out, so lungs grow more in height than width
// and hardly at the top. The scale is taken from the top of the lungs
// (transform-origin in index.css).
const FULL: [number, number] = [1.12, 1.24];
const EMPTY: [number, number] = [1, 1];
const GLOW_FULL = 1.15;

// [from, to] lung scale for each phase
const PHASE_SCALES: Record<PhaseType, [[number, number], [number, number]]> = {
  inhale: [EMPTY, FULL],
  holdIn: [FULL, FULL],
  exhale: [FULL, EMPTY],
  holdOut: [EMPTY, EMPTY],
};

// Close to the ease-in-out sine curve
const BREATH_EASING = 'cubic-bezier(0.37, 0, 0.63, 1)';

// Lung color when idle or paused
const IDLE_FILL = 'var(--lung)';

// Halo in the lung color, so the dark timer text stays readable where it
// crosses the gap between the lungs or the dark page.
const HALO_OFFSETS: [number, number][] = [
  [-3, 0], [3, 0], [0, -3], [0, 3], [-2, -2], [2, -2], [-2, 2], [2, 2],
];

const textHalo = (color: string) =>
  [...HALO_OFFSETS.map(([x, y]) => `${x}px ${y}px 0 ${color}`), `0 0 8px ${color}`].join(', ');

// Alpha profile of a soft glow, as [% of gradient radius, hex alpha]
const GLOW_STOPS: [number, string][] = [
  [0, 'fd'], [21, 'f4'], [41, 'c9'], [51, '9f'], [61, '6f'],
  [71, '42'], [80, '20'], [90, '0d'], [100, '00'],
];

const GLOW_GRADIENTS = Object.fromEntries(
  Object.entries(PHASE_COLORS).map(([p, color]) => [
    p,
    `radial-gradient(circle closest-side, ${GLOW_STOPS.map(([pct, a]) => `${color}${a} ${pct}%`).join(', ')})`,
  ])
) as Record<PhaseType, string>;

const PHASES = Object.keys(PHASE_COLORS) as PhaseType[];

// The two lungs, seen from the front. The right lung (on the left here) has
// three lobes; the left one two, with the notch where the heart sits.
const LUNGS =
  'M88 52C87 38 80 27 68 28C50 30 37 56 31 84C25 112 21 141 24 162C25 171 32 174 39 169C53 158 71 151 86 157C93 160 95 150 93 138C91 120 94 102 92 86C91 72 89 62 88 52Z' +
  'M112 52C113 38 120 27 132 28C150 30 163 56 169 84C175 112 179 141 176 162C175 171 168 174 161 169C149 160 132 156 121 158C115 159 112 151 117 146C125 140 129 128 123 118C116 110 108 104 108 90C108 72 111 62 112 52Z';
// Fissures between the lobes
const FISSURES = 'M30 104C45 116 57 135 62 156M37 112C55 105 73 102 91 104M170 98C156 113 145 133 140 157';
// Main bronchi from the end of the trachea, then the branches in each lobe
const BRONCHI = 'M100 66V72Q93 78 87 88M100 72Q108 78 115 90';
const BRANCHES =
  'M87 88Q79 78 71 60M87 88Q74 96 57 104M87 88Q83 112 72 138M115 90Q123 76 131 60M115 90Q126 108 141 128M115 90Q120 114 127 148';
const TWIGS =
  'M71 60Q62 54 55 52M71 60Q72 50 73 41M57 104Q47 99 40 94M57 104Q49 114 45 123M72 138Q60 140 51 150M72 138Q74 150 72 158M131 60Q140 54 147 52M131 60Q130 50 129 41M141 128Q151 123 158 116M141 128Q149 138 153 149M127 148Q136 154 147 156';
const RINGS = 'M96.5 22h7M96.5 30h7M96.5 38h7M96.5 46h7M96.5 54h7M96.5 62h7';
// Outline of full lungs, the same transform as the animation's end
// Scaled about (100, 60), the same point as transform-origin on .bc__lg in
// index.css; keep the two in step
const FULL_OUTLINE = `translate(100 60) scale(${FULL[0]} ${FULL[1]}) translate(-100 -60)`;

const scale = ([x, y]: [number, number]) => `scale(${x}, ${y})`;

export const BreathCircle = ({
  phase,
  phaseKey,
  phaseDurationMs,
  status,
  getPhaseElapsedMs,
  seconds,
  isActive,
  onClick
}: BreathCircleProps) => {
  const isHolding = phase === 'holdIn' || phase === 'holdOut';

  // One Web Animation per phase for the lungs and one for the glow; idle or
  // finished cancels them. Both are HTML layers, so the browser moves them
  // without repainting.
  const lungRef = useRef<HTMLDivElement>(null);
  const glowRef = useRef<HTMLDivElement>(null);
  const animsRef = useRef<Animation[]>([]);
  const animPhaseKeyRef = useRef<number | null>(null);

  useLayoutEffect(() => {
    const lung = lungRef.current;
    if (!lung || typeof lung.animate !== 'function') return;

    if (status !== 'running' && status !== 'paused') {
      animsRef.current.forEach((a) => a.cancel());
      animsRef.current = [];
      animPhaseKeyRef.current = null;
      return;
    }

    const duration = Math.max(phaseDurationMs, 1);
    if (!animsRef.current.length || animPhaseKeyRef.current !== phaseKey) {
      animsRef.current.forEach((a) => a.cancel());
      const [from, to] = PHASE_SCALES[phase];
      const timing: KeyframeAnimationOptions = { duration, easing: BREATH_EASING, fill: 'both' };
      // Full lungs have a scale above 1; the glow grows with them
      const glowScale = (s: [number, number]) => `scale(${s[1] > 1 ? GLOW_FULL : 1})`;
      animsRef.current = [
        lung.animate([{ transform: scale(from) }, { transform: scale(to) }], timing),
      ];
      const glow = glowRef.current;
      if (glow)
        animsRef.current.push(
          glow.animate([{ transform: glowScale(from) }, { transform: glowScale(to) }], timing)
        );
      animPhaseKeyRef.current = phaseKey;
    } else {
      // Same phase, but the duration may have been edited
      animsRef.current.forEach((a) => a.effect?.updateTiming({ duration }));
    }

    // play()/pause() first: play() on a finished animation rewinds to 0, so the
    // timer's elapsed time is applied afterwards to keep both clocks in sync.
    const at = Math.min(getPhaseElapsedMs(), duration);
    animsRef.current.forEach((a) => {
      if (status === 'running') a.play();
      else a.pause();
      a.currentTime = at;
    });
  }, [status, phase, phaseKey, phaseDurationMs, getPhaseElapsedMs]);

  useEffect(() => () => {
    animsRef.current.forEach((a) => a.cancel());
    animsRef.current = [];
    animPhaseKeyRef.current = null;
  }, []);

  const isPaused = status === 'paused';
  // The session is under way (running or paused), so the phase stays on screen
  const inSession = isActive || isPaused;
  const label = isActive ? PHASE_LABELS[phase] : isPaused ? 'Paused' : 'Start';

  const fillColor = isActive ? PHASE_COLORS[phase] : IDLE_FILL;
  const halo = textHalo(fillColor);

  return (
    <div className="bc" style={{ '--fill': fillColor }}>
      {/* Outlines of empty and full lungs, while a session is under way */}
      {inSession && (
        <svg viewBox="0 0 200 200" aria-hidden="true" className="bc__l bc__ol">
          <path d={LUNGS} />
          <path d={LUNGS} transform={FULL_OUTLINE} />
        </svg>
      )}

      {/* Glow: a radial gradient per phase, cross-faded with opacity only.
          It pulses during holds. */}
      {/* Kept while paused, only hidden, so its animation stays attached */}
      {inSession && (
        <div ref={glowRef} className={`bc__gw${isActive ? '' : ' bc__gw--off'}`} aria-hidden="true">
          <div className={`bc__gl${isHolding ? ' bc__gl--hold' : ''}`}>
            {PHASES.map((p) => (
              <div
                key={p}
                className={`bc__g${p === phase ? ' bc__g--on' : ''}`}
                style={{ backgroundImage: GLOW_GRADIENTS[p] }}
              />
            ))}
          </div>
        </div>
      )}

      {/* Lungs, scaled from the top */}
      <div ref={lungRef} className="bc__l bc__lg" aria-hidden="true">
        <svg viewBox="0 0 200 200">
          <path className="bc__sh" d={LUNGS} />
          <path className="bc__fs" d={FISSURES} />
          <path className="bc__tr" stroke-width="7" d={BRONCHI} />
          <path className="bc__br" stroke-width="2.6" d={BRANCHES} />
          <path className="bc__br" stroke-width="1.6" d={TWIGS} />
        </svg>
      </div>

      {/* Trachea: it stays put while the lungs move */}
      <svg viewBox="0 0 200 200" aria-hidden="true" className="bc__l">
        <path className="bc__tr" stroke-width="9" d="M100 14V70" />
        <path className="bc__rg" d={RINGS} />
      </svg>

      {/* Screen reader phase announcements. Always rendered so the live region
          exists before the first change; the key re-announces a repeated label. */}
      <div className="sr" aria-live="polite" aria-atomic="true">
        {isActive && <span key={phaseKey}>{label}</span>}
      </div>

      {/* The name leaves out the phase (the live region announces it) and the
          seconds, so it does not change while the session runs. */}
      <button
        type="button"
        onClick={onClick}
        aria-label={isActive ? 'Pause breathing' : isPaused ? 'Resume breathing' : 'Start breathing'}
        className="bc__bt"
      >
        <span className="bc__lb">
          <span
            key={label} // Restarts the entrance on change
            className={`bc__tx${inSession ? ' bc__tx--sm' : ''}`}
            style={{ textShadow: halo }}
          >
            {label}
          </span>
        </span>

        {/* Timer: shown once the session is under way */}
        {inSession && (
          <span className="bc__n" style={{ textShadow: halo }}>
            {seconds}
          </span>
        )}
      </button>
    </div>
  );
};
