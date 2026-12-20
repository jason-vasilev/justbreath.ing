import React, { useId, useState } from "react";
import {
  Play,
  Pause,
  RotateCcw,
  Repeat,
  Volume2,
  Vibrate,
  Moon,
  Sun,
  BookOpen,
  X,
  CircleAlert,
  ArrowUpRight,
} from "lucide-react";
import { Protocol } from "../types";
import {
  PROTOCOLS,
  MAX_DURATION,
  PHASE_ORDER,
  PHASE_LABELS,
} from "../constants";
import {
  CAN_VIBRATE,
  sampleVibration,
  TimerStatus,
} from "../hooks/useBreathTimer";
import { TICK_SOUNDS, TickSound, previewSound, tickUrl } from "../hooks/sounds";

type Phase = (typeof PHASE_ORDER)[number];

interface SidebarProps {
  currentProtocol: Protocol;
  onProtocolChange: (p: Protocol) => void;
  onDurationChange: (key: keyof Protocol["durations"], val: number) => void;
  status: TimerStatus;
  /** Desktop shows the logo here; the mobile drawer is titled "Settings". */
  isDesktop: boolean;
  onToggle: () => void;
  onReset: () => void;
  isLooping: boolean;
  setIsLooping: (v: boolean) => void;
  enableSound: boolean;
  setEnableSound: (v: boolean) => void;
  enableVibration: boolean;
  setEnableVibration: (v: boolean) => void;
  tickSound: TickSound;
  setTickSound: (v: TickSound) => void;
  darkMode: boolean;
  toggleDarkMode: () => void;
  onCloseMobile: () => void;
}

// Logo (the page's h1). The split spans are hidden from AT and the name is
// given once as plain text so it is not read in pieces.
export const Logo = () => (
  <h1 className="select-none text-2xl font-medium tracking-tight">
    <span className="sr-only">justbreath.ing</span>
    <span aria-hidden="true">
      justbreath<span className="text-primary">.</span>ing
    </span>
  </h1>
);

// Voice recordings on Freesound, credited at the bottom of the settings
const VOICE_CREDITS = [
  { title: "inhale", url: "https://freesound.org/people/tim.kahn/sounds/106888/" },
  { title: "exhale", url: "https://freesound.org/people/tim.kahn/sounds/106887/" },
  { title: "hold me down", url: "https://freesound.org/people/tim.kahn/sounds/80917/" },
];

const creditLink = {
  target: "_blank",
  rel: "noreferrer",
  className: "underline underline-offset-2",
} as const;

// Entrance: each section fades up a little after the one before it.
const rise = (step: number) =>
  ({
    className: "motion-safe:animate-rise",
    style: { animationDelay: `${step * 70}ms` },
  }) as const;

const sectionTitle =
  "text-xs font-medium uppercase tracking-[0.08em] text-on-surface-dim";

// "4 – 7 – 8": the non-zero phases in order
const patternOf = (d: Protocol["durations"]) =>
  PHASE_ORDER.map((k) => d[k])
    .filter((v) => v > 0)
    .join(" – ");

// Switch (hidden native checkbox; track and knob styled via `peer-*`)

interface SwitchProps {
  label: string;
  hint: string;
  icon: React.ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

const Switch: React.FC<SwitchProps> = ({
  label,
  hint,
  icon,
  checked,
  onChange,
}) => (
  <label className="flex items-center gap-3 px-4 py-3 cursor-pointer hover:bg-on-surface/5 transition-colors">
    <span className="text-on-surface-dim">{icon}</span>
    <span className="flex-1 min-w-0">
      <span className="block font-medium">{label}</span>
      <span className="block text-sm text-on-surface-dim">{hint}</span>
    </span>
    <span className="relative inline-flex shrink-0 w-11 h-6">
      <input
        type="checkbox"
        role="switch"
        className="sr-only peer"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span
        aria-hidden="true"
        className="absolute inset-0 rounded-full transition-colors duration-200 bg-outline peer-checked:bg-primary peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus"
      />
      <span
        aria-hidden="true"
        className="absolute top-1 left-1 w-4 h-4 rounded-full bg-white transition-transform duration-200 ease-out-expo peer-checked:translate-x-5"
      />
    </span>
  </label>
);

export const Sidebar: React.FC<SidebarProps> = ({
  currentProtocol,
  onProtocolChange,
  onDurationChange,
  status,
  isDesktop,
  onToggle,
  onReset,
  isLooping,
  setIsLooping,
  enableSound,
  setEnableSound,
  enableVibration,
  setEnableVibration,
  tickSound,
  setTickSound,
  darkMode,
  toggleDarkMode,
  onCloseMobile,
}) => {
  const isCustom = currentProtocol.id === "custom";
  const isRunning = status === "running";
  const id = useId();
  const timingErrorId = `${id}-timing-error`;
  // Text typed into a duration field, kept until blur so it can be empty or
  // rejected without the field jumping back
  const [drafts, setDrafts] = useState<Partial<Record<Phase, string>>>({});

  const othersAreZero = (phase: Phase) =>
    PHASE_ORDER.every((k) => k === phase || currentProtocol.durations[k] === 0);
  const zeroPhase = isCustom
    ? PHASE_ORDER.find(
        (k) =>
          drafts[k] !== undefined &&
          drafts[k] !== "" &&
          Number(drafts[k]) === 0 &&
          othersAreZero(k),
      )
    : undefined;

  // Commit finite values clamped to 0-MAX_DURATION; skip empty, NaN and all-zero
  const handleDurationInput = (phase: Phase, raw: string) => {
    const value = raw.trim() === "" ? NaN : Number(raw);
    if (!Number.isFinite(value)) {
      setDrafts((d) => ({ ...d, [phase]: raw }));
      return;
    }
    const clamped = Math.min(MAX_DURATION, Math.max(0, value));
    setDrafts((d) => ({
      ...d,
      [phase]: clamped === value ? raw : String(clamped),
    }));
    if (clamped === 0 && othersAreZero(phase)) return;
    onDurationChange(phase, clamped);
  };

  const clearDraft = (phase: Phase) =>
    setDrafts((d) => {
      const next = { ...d };
      delete next[phase];
      return next;
    });

  return (
    <aside className="h-full w-full flex flex-col bg-surface text-on-surface">
      {/* Header */}
      <div className="px-5 lg:px-8 pt-5 lg:pt-7 pb-3 flex items-center justify-between gap-2 shrink-0">
        {isDesktop ? (
          <Logo />
        ) : (
          <h2 className="text-xl font-medium">Settings</h2>
        )}
        <div className="flex items-center -mr-2">
          <button
            type="button"
            onClick={toggleDarkMode}
            aria-label={darkMode ? "Use light theme" : "Use dark theme"}
            title={darkMode ? "Use light theme" : "Use dark theme"}
            className="icon-btn"
          >
            {darkMode ? (
              <Sun size={22} aria-hidden="true" />
            ) : (
              <Moon size={22} aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close settings"
            className="icon-btn md:hidden"
          >
            <X size={22} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Scrollable Content */}
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="px-5 lg:px-8 py-4 space-y-8 w-full max-w-2xl mx-auto">
          {/* Protocol Selection */}
          <fieldset {...rise(0)}>
            <legend className={`${sectionTitle} mb-3`}>Protocol</legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {PROTOCOLS.map((p) => {
                const selected = p.id === currentProtocol.id;
                return (
                  <label
                    key={p.id}
                    className={`relative flex items-center justify-between gap-3 min-h-14 px-4 py-2.5 rounded-xl border cursor-pointer transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus ${
                      selected
                        ? "border-primary bg-primary-container text-on-primary-container"
                        : "border-outline-subtle bg-surface-low hover:bg-primary/8"
                    }`}
                  >
                    <input
                      type="radio"
                      name={`${id}-protocol`}
                      className="sr-only"
                      checked={selected}
                      onChange={() => onProtocolChange(p)}
                    />
                    <span className="font-medium">{p.name}</span>
                    <span
                      className={`text-sm tabular-nums whitespace-nowrap ${selected ? "" : "text-on-surface-dim"}`}
                    >
                      {p.id === "custom" ? "Yours" : patternOf(p.durations)}
                    </span>
                  </label>
                );
              })}
            </div>
            <p className="mt-3 text-[0.95rem] leading-relaxed text-on-surface-dim">
              {currentProtocol.description}
            </p>
          </fieldset>

          {/* Timing: editable only for the custom protocol */}
          {isCustom && (
            <section
              className="motion-safe:animate-rise"
              aria-labelledby={`${id}-timing`}
            >
              <h2 id={`${id}-timing`} className={`${sectionTitle} mb-3`}>
                Your timing, in seconds
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {PHASE_ORDER.map((phase) => (
                  <div
                    key={phase}
                    className="px-3 pt-2 pb-1.5 rounded-xl border border-outline-subtle bg-surface-low transition-colors focus-within:border-primary has-aria-invalid:border-error"
                  >
                    <label
                      htmlFor={`${id}-${phase}`}
                      className="block text-sm text-on-surface-dim"
                    >
                      {phase === "holdOut" ? "Hold empty" : PHASE_LABELS[phase]}
                    </label>
                    <input
                      id={`${id}-${phase}`}
                      type="number"
                      inputMode="decimal"
                      min="0"
                      max={MAX_DURATION}
                      step="0.5"
                      value={drafts[phase] ?? currentProtocol.durations[phase]}
                      onChange={(e) =>
                        handleDurationInput(phase, e.target.value)
                      }
                      onBlur={() => clearDraft(phase)}
                      aria-invalid={zeroPhase === phase || undefined}
                      aria-describedby={
                        zeroPhase === phase ? timingErrorId : undefined
                      }
                      className="w-full bg-transparent text-2xl font-medium tabular-nums outline-hidden"
                    />
                  </div>
                ))}
              </div>
              {zeroPhase && (
                <p
                  id={timingErrorId}
                  role="alert"
                  className="mt-3 flex items-start gap-2 text-sm font-medium text-error"
                >
                  <CircleAlert
                    size={18}
                    aria-hidden="true"
                    className="shrink-0"
                  />
                  At least one phase must be longer than 0 seconds.
                </p>
              )}
            </section>
          )}

          {/* Options */}
          <section {...rise(1)} aria-labelledby={`${id}-options`}>
            <h2 id={`${id}-options`} className={`${sectionTitle} mb-3`}>
              Options
            </h2>
            <div className="rounded-xl border border-outline-subtle bg-surface-low overflow-hidden divide-y divide-outline-subtle">
              <Switch
                label="Loop"
                hint="Repeats until you stop"
                icon={<Repeat size={20} aria-hidden="true" />}
                checked={isLooping}
                onChange={setIsLooping}
              />
              <Switch
                label="Voice and ticks"
                hint="Hear each phase and second"
                icon={<Volume2 size={20} aria-hidden="true" />}
                checked={enableSound}
                onChange={setEnableSound}
              />
              {/* TEMPORARY: compare tick sounds. Remove once one is chosen. */}
              {enableSound && (
                <label className="flex items-center gap-3 px-4 py-3">
                  {/* Lines the text up with the switch rows, which have an icon */}
                  <span className="w-5 shrink-0" aria-hidden="true" />
                  <span className="flex-1 font-medium">Tick sound</span>
                  <select
                    value={tickSound}
                    onChange={(e) => {
                      const next = e.target.value as TickSound;
                      setTickSound(next);
                      previewSound(tickUrl(next), 0.6);
                    }}
                    className="rounded-lg border border-outline bg-surface-low px-3 py-2 text-on-surface"
                  >
                    {TICK_SOUNDS.map((t) => (
                      <option key={t} value={t}>
                        {t.replace("_", " ")}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {/* Hidden where vibration can't work, such as on iPhones */}
              {CAN_VIBRATE && (
                <Switch
                  label="Vibration"
                  hint="Feel each phase and second"
                  icon={<Vibrate size={20} aria-hidden="true" />}
                  checked={enableVibration}
                  onChange={(on) => {
                    setEnableVibration(on);
                    if (on) sampleVibration();
                  }}
                />
              )}
            </div>
          </section>

          {/* Resources */}
          {currentProtocol.resources.length > 0 && (
            <section {...rise(2)} aria-labelledby={`${id}-resources`}>
              <h2
                id={`${id}-resources`}
                className={`${sectionTitle} mb-3 flex items-center gap-2`}
              >
                <BookOpen size={14} aria-hidden="true" /> Read more
              </h2>
              <ul className="space-y-1">
                {currentProtocol.resources.map((r) => (
                  <li key={r.url}>
                    <a
                      href={r.url}
                      target="_blank"
                      rel="noreferrer"
                      className="group inline-block py-1 text-[0.95rem] text-primary"
                    >
                      <span className="underline decoration-1 underline-offset-4 group-hover:decoration-2">
                        {r.title}
                      </span>
                      <span className="sr-only"> (opens in a new tab)</span>
                      {/* The no-break space keeps the icon with the last word */}
                      {"\u00a0"}
                      <ArrowUpRight
                        size={16}
                        aria-hidden="true"
                        className="inline align-[-0.15em]"
                      />
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Attribution the voice recordings' licence (CC BY 4.0) asks
              for: author, links to the sounds and licence, and our edits */}
          <p className="text-sm text-on-surface-dim">
            Voice:{" "}
            {VOICE_CREDITS.map((c, i) => (
              <React.Fragment key={c.url}>
                {i > 0 && ", "}
                <a href={c.url} {...creditLink}>
                  {c.title}
                </a>
              </React.Fragment>
            ))}{" "}
            by{" "}
            <a href="https://freesound.org/people/tim.kahn/" {...creditLink}>
              tim.kahn
            </a>
            , licensed{" "}
            <a href="https://creativecommons.org/licenses/by/4.0/" {...creditLink}>
              CC BY 4.0
            </a>
            . Shortened and sped up.
          </p>
        </div>
      </div>

      {/* Bottom Actions */}
      <div className="px-5 lg:px-8 py-4 border-t border-outline-subtle shrink-0">
        <div className="w-full max-w-2xl mx-auto flex gap-2">
          <button
            type="button"
            onClick={onToggle}
            className="btn btn-filled flex-1"
          >
            {isRunning ? (
              <Pause size={18} fill="currentColor" aria-hidden="true" />
            ) : (
              <Play size={18} fill="currentColor" aria-hidden="true" />
            )}
            {isRunning ? "Pause" : status === "paused" ? "Resume" : "Start"}
          </button>
          <button type="button" onClick={onReset} className="btn btn-outlined">
            <RotateCcw size={18} aria-hidden="true" />
            Reset
          </button>
        </div>
      </div>
    </aside>
  );
};
