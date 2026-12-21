import type { TargetedPointerEvent } from "preact";
import { useState, useEffect, useMemo, useRef } from "preact/hooks";
import { SlidersHorizontal } from "./components/Icons";
import { Sidebar } from "./components/Sidebar";
import { Logo } from "./components/Logo";
import { BreathCircle } from "./components/BreathCircle";
import { useBreathTimer } from "./hooks/useBreathTimer";
import { DEFAULT_TICK, TickSound, isTickSound } from "./hooks/sounds";
import { Protocol } from "./types";
import {
  PROTOCOLS,
  clampDuration,
  PHASE_ORDER,
  PHASE_LABELS,
  PHASE_COLORS,
} from "./constants";

const STORAGE_KEY = "breathflow-settings";
// Where the drawer becomes a static panel; keep in step with index.css
const DESKTOP_QUERY = "(min-width: 768px)";
const DRAWER_ID = "settings-drawer";
const MAIN_ID = "breath-main";
// Left panel width limits and keyboard step, in percent
const MIN_LEFT_W = 20;
const MAX_LEFT_W = 80;
const LEFT_W_STEP = 2;
// The settings panel never gets narrower than this on desktop, so its
// cards and switches keep their text on one line. Keep in step with the
// width of .app__mn in index.css.
const SIDEBAR_MIN_REM = 24;
// Widest the left panel can be in this window, in percent. Never under the
// minimum: below about 480px the settings panel's 24rem leaves no room, but
// that is the phone layout, where this width is not used.
const maxLeftW = () => {
  const remPx = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  const fit = 100 - ((SIDEBAR_MIN_REM * remPx) / window.innerWidth) * 100;
  return Math.max(MIN_LEFT_W, Math.min(MAX_LEFT_W, fit));
};
const clampLeftW = (w: number) => Math.max(MIN_LEFT_W, Math.min(maxLeftW(), w));
const FOCUSABLE =
  'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';
const CUSTOM_PROTOCOL = PROTOCOLS.find((p) => p.id === "custom")!;
const PHASE_KEYS = PHASE_ORDER;
// Keys that already act on the focused control, so Space is left to them
const SPACE_TARGETS =
  'button, a, input, select, textarea, summary, [role="separator"], [contenteditable]';

type Durations = Protocol["durations"];

// Accepts only an object with all four phases, each a finite number. Values
// out of range, such as from an older version, are fitted into it.
const parseDurations = (value: unknown): Durations | null => {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const durations = {} as Durations;
  for (const key of PHASE_KEYS) {
    const v = raw[key];
    if (typeof v !== "number" || !Number.isFinite(v)) return null;
    durations[key] = clampDuration(key, v);
  }
  return durations;
};

// Read saved settings synchronously so the first render already uses them.
// index.html applies the same darkMode rule before the app loads.
const loadSettings = (): Record<string, unknown> => {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch (e) {
    console.error("Failed to load settings", e);
    return {};
  }
};

export default function App() {
  const [saved] = useState(loadSettings);

  const [protocol, setProtocol] = useState<Protocol>(() => ({
    ...(PROTOCOLS.find((p) => p.id === saved.protocolId) || PROTOCOLS[0]),
  }));
  // Custom durations live apart from the selected protocol, so they survive
  // switching to a preset and back
  const [customDurations, setCustomDurations] = useState<Durations>(() => {
    return (
      parseDurations(saved.customDurations) ?? { ...CUSTOM_PROTOCOL.durations }
    );
  });
  const currentProtocol = useMemo<Protocol>(
    () =>
      protocol.id === "custom"
        ? { ...protocol, durations: customDurations }
        : protocol,
    [protocol, customDurations],
  );
  const [isLooping, setIsLooping] = useState(() =>
    typeof saved.isLooping === "boolean" ? saved.isLooping : true,
  );
  const [enableSound, setEnableSound] = useState(() =>
    typeof saved.enableSound === "boolean" ? saved.enableSound : false,
  );
  const [enableVibration, setEnableVibration] = useState(() =>
    typeof saved.enableVibration === "boolean" ? saved.enableVibration : false,
  );
  const [tickSound, setTickSound] = useState<TickSound>(() =>
    isTickSound(saved.tickSound) ? saved.tickSound : DEFAULT_TICK,
  );
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isDesktop, setIsDesktop] = useState(
    () => !!window.matchMedia && window.matchMedia(DESKTOP_QUERY).matches,
  );
  const drawerRef = useRef<HTMLDivElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const wasOpenRef = useRef(sidebarOpen);
  // Below md the open drawer behaves as a modal dialog
  const isMobileDrawerOpen = sidebarOpen && !isDesktop;

  const [darkMode, setDarkMode] = useState(() =>
    typeof saved.darkMode === "boolean"
      ? saved.darkMode
      : !!window.matchMedia &&
        window.matchMedia("(prefers-color-scheme: dark)").matches,
  );

  // Resizable layout state (percentage)
  const [leftPanelWidth, setLeftPanelWidth] = useState(() =>
    typeof saved.leftPanelWidth === "number" &&
    Number.isFinite(saved.leftPanelWidth)
      ? // Only the fixed limits: a narrow window now must not overwrite the
        // width saved on a wide one. The CSS min() on .app__mn fits it.
        Math.max(MIN_LEFT_W, Math.min(MAX_LEFT_W, saved.leftPanelWidth))
      : 50,
  );
  // Widest the left panel can be now; updated on resize for the separator's
  // announced values
  const [maxW, setMaxW] = useState(() => Math.round(maxLeftW()));
  useEffect(() => {
    // Rounded, as announced, so most resize events change nothing
    const onResize = () => setMaxW(Math.round(maxLeftW()));
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  const mainRef = useRef<HTMLElement>(null);
  const handleRef = useRef<HTMLDivElement>(null);
  const stopDragRef = useRef<(() => void) | null>(null);

  // Save persistence & Apply Theme
  useEffect(() => {
    // Storage can be full or blocked (private mode); the app works without it
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          protocolId: currentProtocol.id,
          customDurations,
          isLooping,
          enableSound,
          enableVibration,
          tickSound,
          darkMode,
          leftPanelWidth,
        }),
      );
    } catch (e) {
      console.error("Failed to save settings", e);
    }

    const root = document.documentElement;
    root.dataset.theme = darkMode ? "dark" : "light";
    // Match the browser chrome to the page background
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute(
        "content",
        getComputedStyle(root).getPropertyValue("--s").trim(),
      );
  }, [
    currentProtocol.id,
    customDurations,
    isLooping,
    enableSound,
    tickSound,
    enableVibration,
    darkMode,
    leftPanelWidth,
  ]);

  // Remove drag listeners if unmounted mid-drag
  useEffect(() => () => stopDragRef.current?.(), []);

  // Track the md breakpoint so the drawer is only inert/modal on mobile
  useEffect(() => {
    if (!window.matchMedia) return;
    const mql = window.matchMedia(DESKTOP_QUERY);
    const onChange = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    setIsDesktop(mql.matches);
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, []);

  // Close the mobile drawer on Escape
  useEffect(() => {
    if (!isMobileDrawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSidebarOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [isMobileDrawerOpen]);

  // On open/close transitions (not on mount), move focus into the drawer
  // or back to the menu button. Desktop focus is left alone.
  useEffect(() => {
    if (wasOpenRef.current === sidebarOpen) return;
    wasOpenRef.current = sidebarOpen;
    if (isDesktop) return;
    if (sidebarOpen) {
      const drawer = drawerRef.current;
      (drawer?.querySelector<HTMLElement>(FOCUSABLE) ?? drawer)?.focus();
    } else {
      menuButtonRef.current?.focus();
    }
  }, [sidebarOpen, isDesktop]);

  // Hook logic
  const {
    status,
    isActive,
    phase,
    phaseKey,
    phaseDurationMs,
    getPhaseElapsedMs,
    secondsRemaining,
    cycles,
    toggle,
    reset,
  } = useBreathTimer({
    durations: currentProtocol.durations,
    isLooping,
    enableSound,
    enableVibration,
    tickSound,
  });

  // Space starts and pauses, unless a control that uses Space has focus
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== "Space" || e.repeat) return;
      if (e.ctrlKey || e.metaKey || e.altKey || isMobileDrawerOpen) return;
      if (e.target instanceof Element && e.target.closest(SPACE_TARGETS))
        return;
      e.preventDefault();
      toggle();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [toggle, isMobileDrawerOpen]);

  // Keep the screen awake while a session runs. The browser drops the lock
  // when the tab is hidden, so ask again when it comes back.
  useEffect(() => {
    if (status !== "running" || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let cancelled = false;
    const acquire = async () => {
      try {
        const next = await navigator.wakeLock.request("screen");
        if (cancelled) next.release().catch(() => {});
        else lock = next;
      } catch {
        // Denied (low battery, permissions): the session still runs
      }
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") acquire();
    };
    acquire();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
      lock?.release().catch(() => {});
    };
  }, [status]);

  // Dragging Logic: write --left-w on each move, commit to state (and storage)
  // on pointer-up. touch-action: none on the handle stops touch drags from
  // scrolling.
  const handlePointerDown = (e: TargetedPointerEvent<HTMLDivElement>) => {
    // Primary button / first touch only
    if (!e.isPrimary || e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    let width = leftPanelWidth;

    const handlePointerMove = (ev: PointerEvent) => {
      width = clampLeftW((ev.clientX / window.innerWidth) * 100);
      mainRef.current?.style.setProperty("--left-w", `${width}%`);
      // Keep the separator value current without a re-render
      handleRef.current?.setAttribute("aria-valuenow", `${Math.round(width)}`);
    };

    const stopDrag = () => {
      document.removeEventListener("pointermove", handlePointerMove);
      document.removeEventListener("pointerup", handlePointerUp);
      document.removeEventListener("pointercancel", handlePointerUp);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      stopDragRef.current = null;
    };

    const handlePointerUp = () => {
      stopDrag();
      setLeftPanelWidth(width);
    };

    document.addEventListener("pointermove", handlePointerMove);
    document.addEventListener("pointerup", handlePointerUp);
    document.addEventListener("pointercancel", handlePointerUp);
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    stopDragRef.current = stopDrag;
  };

  // Keyboard resizing for the separator: one state (and storage) write per key
  const handleSeparatorKeyDown = (e: KeyboardEvent) => {
    let next: number;
    // Step from the width shown, which a narrow window can hold below the saved one
    const shown = clampLeftW(leftPanelWidth);
    switch (e.key) {
      case "ArrowLeft":
        next = shown - LEFT_W_STEP;
        break;
      case "ArrowRight":
        next = shown + LEFT_W_STEP;
        break;
      case "Home":
        next = MIN_LEFT_W;
        break;
      case "End":
        next = maxLeftW();
        break;
      default:
        return;
    }
    e.preventDefault();
    setLeftPanelWidth(clampLeftW(next));
  };

  const handleProtocolChange = (p: Protocol) => {
    reset();
    setProtocol({ ...p });
  };

  // Sidebar fits the value into the allowed range before calling this
  const handleDurationChange = (key: keyof Durations, val: number) => {
    if (currentProtocol.id !== "custom") return;
    setCustomDurations((prev) => ({ ...prev, [key]: val }));
  };

  const inSession = status === "running" || status === "paused";
  const activePhases = PHASE_ORDER.filter(
    (p) => currentProtocol.durations[p] > 0,
  );

  return (
    <div className="app">
      {/* Mobile header (hidden on tablet and desktop) */}
      <header inert={isMobileDrawerOpen} className="app__hd">
        {/* On desktop the settings panel shows the logo, so there is one h1 */}
        {!isDesktop && <Logo />}
        <button
          ref={menuButtonRef}
          type="button"
          onClick={() => setSidebarOpen(!sidebarOpen)}
          aria-label={sidebarOpen ? "Close settings" : "Open settings"}
          aria-expanded={sidebarOpen}
          aria-controls={DRAWER_ID}
          className="ib"
        >
          <SlidersHorizontal aria-hidden="true" />
        </button>
      </header>

      {/* The lungs, in a panel whose width the handle sets */}
      <main
        ref={mainRef}
        id={MAIN_ID}
        inert={isMobileDrawerOpen}
        className="app__mn"
        style={{ "--left-w": `${leftPanelWidth}%` }}
      >
        {/* Backdrop: a soft primary glow that drifts slowly */}
        <div aria-hidden="true" className="app__bg" />

        {/* The lungs take the free space, so the strip below never covers them */}
        <div className="app__st">
          <div className="app__sc">
            <BreathCircle
              phase={phase}
              phaseKey={phaseKey}
              phaseDurationMs={phaseDurationMs}
              status={status}
              getPhaseElapsedMs={getPhaseElapsedMs}
              seconds={secondsRemaining}
              isActive={isActive}
              onClick={toggle}
            />
          </div>
        </div>

        {/* Session strip: the phases of this protocol, with the current one lit.
            Hidden on very short screens (phone in landscape), where the
            lungs need all the room. */}
        <div className="ph">
          <ol aria-label={`${currentProtocol.name} phases`} className="ph__ls">
            {activePhases.map((p) => {
              const current = inSession && p === phase;
              return (
                <li
                  key={p}
                  aria-current={current ? "step" : undefined}
                  className={`ph__it${current ? " ph__it--on" : ""}`}
                >
                  <span
                    aria-hidden="true"
                    className="ph__dt"
                    style={{ background: PHASE_COLORS[p] }}
                  />
                  {PHASE_LABELS[p]}
                  <span className="ph__s">{currentProtocol.durations[p]}s</span>
                </li>
              );
            })}
          </ol>
          <p className="ph__nt">
            {cycles > 0 ? (
              `${cycles} ${cycles === 1 ? "cycle" : "cycles"} done`
            ) : inSession ? null : (
              <>
                Tap the lungs
                <span className="ph__kb"> or press Space</span> to begin
              </>
            )}
          </p>
        </div>
      </main>

      {/* Resize handle (desktop only). Its ::before widens the hit area to
          20px without changing how it looks. */}
      <div
        ref={handleRef}
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize panels"
        aria-controls={MAIN_ID}
        aria-valuenow={Math.round(Math.min(maxW, leftPanelWidth))}
        aria-valuemin={MIN_LEFT_W}
        aria-valuemax={Math.round(maxW)}
        tabIndex={0}
        className="app__rs"
        onPointerDown={handlePointerDown}
        onKeyDown={handleSeparatorKeyDown}
      >
        <div className="app__gr" />
      </div>

      {/* Settings: a drawer on mobile, the rest of the width on desktop */}
      <div
        ref={drawerRef}
        id={DRAWER_ID}
        tabIndex={isMobileDrawerOpen ? -1 : undefined}
        // Off-screen on mobile when closed, so keep its controls out of the tab order
        inert={!sidebarOpen && !isDesktop}
        role={isMobileDrawerOpen ? "dialog" : undefined}
        aria-modal={isMobileDrawerOpen ? true : undefined}
        aria-label={isMobileDrawerOpen ? "Settings" : undefined}
        className={`app__dr${sidebarOpen ? " app__dr--open" : ""}`}
      >
        <Sidebar
          currentProtocol={currentProtocol}
          onProtocolChange={handleProtocolChange}
          onDurationChange={handleDurationChange}
          status={status}
          isDesktop={isDesktop}
          onToggle={toggle}
          onReset={reset}
          isLooping={isLooping}
          setIsLooping={setIsLooping}
          enableSound={enableSound}
          setEnableSound={setEnableSound}
          enableVibration={enableVibration}
          setEnableVibration={setEnableVibration}
          tickSound={tickSound}
          setTickSound={setTickSound}
          darkMode={darkMode}
          toggleDarkMode={() => setDarkMode((d) => !d)}
          onCloseMobile={() => setSidebarOpen(false)}
        />
      </div>

      {/* Overlay behind the mobile drawer */}
      {isMobileDrawerOpen && (
        <div className="app__ov" onClick={() => setSidebarOpen(false)} />
      )}
    </div>
  );
}
