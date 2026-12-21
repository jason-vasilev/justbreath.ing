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
  ArrowUpRight,
  Metronome,
} from "lucide-react";
import { Protocol } from "../types";
import {
  PROTOCOLS,
  MAX_DURATION,
  PHASE_ORDER,
  PHASE_LABELS,
  clampDuration,
  minDuration,
} from "../constants";
import {
  CAN_VIBRATE,
  sampleVibration,
  TimerStatus,
} from "../hooks/useBreathTimer";
import { TICK_SOUNDS, TickSound, previewSound, tickUrl } from "../hooks/sounds";
import { Logo } from "./Logo";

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

const creditLink = { target: "_blank", rel: "noreferrer" } as const;

// Entrance: each section fades up a little after the one before it.
const rise = (step: number) =>
  ({
    className: "sb__s",
    style: { animationDelay: `${step * 70}ms` },
  }) as const;

// "4 – 7 – 8": the non-zero phases in order
const patternOf = (d: Protocol["durations"]) =>
  PHASE_ORDER.map((k) => d[k])
    .filter((v) => v > 0)
    .join(" – ");

// Switch: a native checkbox, hidden; the track and knob follow its state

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
  <label className="op__r op__r--sw">
    <span className="op__ic">{icon}</span>
    <span className="op__tx">
      <span className="op__lb">{label}</span>
      <span className="op__ht">{hint}</span>
    </span>
    <span className="sw">
      <input
        type="checkbox"
        role="switch"
        className="sw__in"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span aria-hidden="true" className="sw__tr" />
      <span aria-hidden="true" className="sw__kn" />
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
  // Text typed into a duration field, kept until blur so it can be empty or
  // rejected without the field jumping back
  const [drafts, setDrafts] = useState<Partial<Record<Phase, string>>>({});

  // Commit finite values fitted into the allowed range; skip empty and NaN
  const handleDurationInput = (phase: Phase, raw: string) => {
    const value = raw.trim() === "" ? NaN : Number(raw);
    if (!Number.isFinite(value)) {
      setDrafts((d) => ({ ...d, [phase]: raw }));
      return;
    }
    const clamped = clampDuration(phase, value);
    setDrafts((d) => ({
      ...d,
      [phase]: clamped === value ? raw : String(clamped),
    }));
    onDurationChange(phase, clamped);
  };

  const clearDraft = (phase: Phase) =>
    setDrafts((d) => {
      const next = { ...d };
      delete next[phase];
      return next;
    });

  return (
    <aside className="sb">
      {/* Header, as wide as the content below it */}
      <div className="sb__hd">
        <div className="sb__in sb__bar">
          {isDesktop ? <Logo /> : <h2 className="sb__h">Settings</h2>}
          <div className="sb__ac">
            <button
              type="button"
              onClick={toggleDarkMode}
              aria-label={darkMode ? "Use light theme" : "Use dark theme"}
              title={darkMode ? "Use light theme" : "Use dark theme"}
              className="ib"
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
              className="ib sb__x"
            >
              <X size={22} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {/* Scrollable Content */}
      <div className="sb__bd">
        <div className="sb__in sb__ct">
          {/* Protocol Selection */}
          <fieldset {...rise(0)}>
            <legend className="sb__t">Protocol</legend>
            {/* Two columns only when the panel itself has room for them */}
            <div className="pr">
              {PROTOCOLS.map((p) => {
                const selected = p.id === currentProtocol.id;
                return (
                  <label
                    key={p.id}
                    className={`pr__c${selected ? " pr__c--on" : ""}`}
                  >
                    <input
                      type="radio"
                      name={`${id}-protocol`}
                      className="sr"
                      checked={selected}
                      onChange={() => onProtocolChange(p)}
                    />
                    <span className="pr__n">{p.name}</span>
                    <span className="pr__p">
                      {p.id === "custom" ? "Yours" : patternOf(p.durations)}
                    </span>
                  </label>
                );
              })}
            </div>
            <p className="sb__ds">{currentProtocol.description}</p>
          </fieldset>

          {/* Timing: editable only for the custom protocol */}
          {isCustom && (
            <section className="sb__s" aria-labelledby={`${id}-timing`}>
              <h2 id={`${id}-timing`} className="sb__t">
                Your timing, in seconds
              </h2>
              <div className="tm">
                {PHASE_ORDER.map((phase) => (
                  <div key={phase} className="tm__f">
                    <label htmlFor={`${id}-${phase}`} className="tm__l">
                      {phase === "holdOut" ? "Hold empty" : PHASE_LABELS[phase]}
                    </label>
                    <input
                      id={`${id}-${phase}`}
                      type="number"
                      inputMode="decimal"
                      min={minDuration(phase)}
                      max={MAX_DURATION}
                      step="0.5"
                      value={drafts[phase] ?? currentProtocol.durations[phase]}
                      onChange={(e) =>
                        handleDurationInput(phase, e.target.value)
                      }
                      onBlur={() => clearDraft(phase)}
                      className="tm__i"
                    />
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Options */}
          <section {...rise(1)} aria-labelledby={`${id}-options`}>
            <h2 id={`${id}-options`} className="sb__t">
              Options
            </h2>
            <div className="op">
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
              {enableSound && (
                // A div, not a label, so the credit link is not part of
                // the select's name
                <div className="op__r">
                  <span className="op__ic">
                    <Metronome size={20} aria-hidden="true" />
                  </span>
                  <span className="op__tx">
                    <label htmlFor={`${id}-tick`} className="op__lb">
                      Tick sound
                    </label>
                    <span className="op__ht">
                      <a
                        href="https://kenney.nl/assets/interface-sounds"
                        className="op__a"
                        {...creditLink}
                      >
                        By Kenney
                      </a>
                      , licensed under CC0
                    </span>
                  </span>
                  <select
                    id={`${id}-tick`}
                    value={tickSound}
                    onChange={(e) => {
                      const next = e.target.value as TickSound;
                      setTickSound(next);
                      previewSound(tickUrl(next));
                    }}
                    className="op__sl"
                  >
                    {TICK_SOUNDS.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>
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
              <h2 id={`${id}-resources`} className="sb__t sb__t--ic">
                <BookOpen size={14} aria-hidden="true" /> Read more
              </h2>
              <ul className="rl">
                {currentProtocol.resources.map((r) => (
                  <li key={r.url}>
                    <a
                      href={r.url}
                      target="_blank"
                      rel="noreferrer"
                      className="rl__a"
                    >
                      <span className="rl__t">{r.title}</span>
                      <span className="sr"> (opens in a new tab)</span>
                      {/* The no-break space keeps the icon with the last word */}
                      {"\u00a0"}
                      <ArrowUpRight
                        size={16}
                        aria-hidden="true"
                        className="rl__ic"
                      />
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* The tick sounds are CC0, so no credit is required, but it is
              due */}
          <p className="sb__cr">
            Tick sounds:{" "}
            <a href="https://kenney.nl/assets/interface-sounds" {...creditLink}>
              Interface Sounds by Kenney
            </a>
            , licensed{" "}
            <a
              href="https://creativecommons.org/publicdomain/zero/1.0/"
              {...creditLink}
            >
              CC0
            </a>
            .
          </p>
        </div>
      </div>

      {/* Bottom Actions */}
      <div className="sb__ft">
        <div className="sb__in sb__bar">
          <button type="button" onClick={onToggle} className="btn btn--f">
            {isRunning ? (
              <Pause size={18} fill="currentColor" aria-hidden="true" />
            ) : (
              <Play size={18} fill="currentColor" aria-hidden="true" />
            )}
            {isRunning ? "Pause" : status === "paused" ? "Resume" : "Start"}
          </button>
          <button type="button" onClick={onReset} className="btn btn--o">
            <RotateCcw size={18} aria-hidden="true" />
            Reset
          </button>
        </div>
      </div>
    </aside>
  );
};
