import React, { useState, useEffect, useMemo, useRef } from "react";
import { SlidersHorizontal } from "lucide-react";
import { Sidebar, Logo } from "./components/Sidebar";
import { BreathCircle } from "./components/BreathCircle";
import { useBreathTimer } from "./hooks/useBreathTimer";
import { DEFAULT_TICK, TickSound, isTickSound } from "./hooks/sounds";
import { DEFAULT_PALETTE, PaletteId, isPaletteId } from "./palettes";
import { Protocol } from "./types";
import {
  PROTOCOLS,
  clampDuration,
  PHASE_ORDER,
  PHASE_LABELS,
} from "./constants";
import { PhaseType } from "./types";

const STORAGE_KEY = "breathflow-settings";
// Matches Tailwind's md breakpoint, where the drawer becomes a static panel
const DESKTOP_QUERY = "(min-width: 768px)";
const DRAWER_ID = "settings-drawer";
const MAIN_ID = "breath-main";
// Left panel width limits and keyboard step, in percent
const MIN_LEFT_W = 20;
const MAX_LEFT_W = 80;
const LEFT_W_STEP = 2;
// The settings panel never gets narrower than this on desktop, so its
// cards and switches keep their text on one line. Keep in step with the
// md:w-[min(...)] class on <main>.
const SIDEBAR_MIN_REM = 24;
// Widest the left panel can be in this window, in percent
const maxLeftW = () => {
  const remPx = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  return Math.min(MAX_LEFT_W, 100 - ((SIDEBAR_MIN_REM * remPx) / window.innerWidth) * 100);
};
const clampLeftW = (w: number) => Math.min(maxLeftW(), Math.max(MIN_LEFT_W, w));
const FOCUSABLE =
  'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';
const CUSTOM_PROTOCOL = PROTOCOLS.find((p) => p.id === "custom")!;
const PHASE_KEYS = PHASE_ORDER;
// Static class names so Tailwind can find them
const PHASE_DOT: Record<PhaseType, string> = {
  inhale: "bg-phase-inhale",
  holdIn: "bg-phase-holdIn",
  exhale: "bg-phase-exhale",
  holdOut: "bg-phase-holdOut",
};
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
// index.html applies the same darkMode rule before React loads.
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
  // TEMPORARY: colour palette, while choosing one
  const [palette, setPalette] = useState<PaletteId>(() =>
    isPaletteId(saved.palette) ? saved.palette : DEFAULT_PALETTE,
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
      ? clampLeftW(saved.leftPanelWidth)
      : 50,
  );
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
          palette,
          darkMode,
          leftPanelWidth,
        }),
      );
    } catch (e) {
      console.error("Failed to save settings", e);
    }

    const root = document.documentElement;
    root.dataset.theme = darkMode ? "dark" : "light";
    // The purple tokens in index.css are the default; other palettes
    // override them
    if (palette === "purple") delete root.dataset.palette;
    else root.dataset.palette = palette;
    // Match the browser chrome to the page background
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute(
        "content",
        getComputedStyle(root).getPropertyValue("--color-surface").trim(),
      );
  }, [
    currentProtocol.id,
    customDurations,
    isLooping,
    enableSound,
    tickSound,
    palette,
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
  // on pointer-up. touch-none on the handle stops touch drags from scrolling.
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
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
  const handleSeparatorKeyDown = (e: React.KeyboardEvent) => {
    let next: number;
    switch (e.key) {
      case "ArrowLeft":
        next = leftPanelWidth - LEFT_W_STEP;
        break;
      case "ArrowRight":
        next = leftPanelWidth + LEFT_W_STEP;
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

  // Sidebar clamps the value and blocks the all-zero case before calling this
  const handleDurationChange = (key: keyof Durations, val: number) => {
    if (currentProtocol.id !== "custom") return;
    setCustomDurations((prev) => ({ ...prev, [key]: val }));
  };

  const inSession = status === "running" || status === "paused";
  const activePhases = PHASE_ORDER.filter(
    (p) => currentProtocol.durations[p] > 0,
  );

  return (
    <div className="h-dvh w-screen overflow-hidden flex flex-col md:flex-row bg-surface text-on-surface">
      {/* Mobile Header (Hidden on tablet/desktop) */}
      <header
        inert={isMobileDrawerOpen}
        className="md:hidden pl-5 pr-3 py-2 flex justify-between items-center bg-surface border-b border-outline-subtle shrink-0"
      >
        {/* On desktop the settings panel shows the logo, so there is one h1 */}
        {!isDesktop && <Logo />}
        <button
          ref={menuButtonRef}
          type="button"
          onClick={() => setSidebarOpen(!sidebarOpen)}
          aria-label={sidebarOpen ? "Close settings" : "Open settings"}
          aria-expanded={sidebarOpen}
          aria-controls={DRAWER_ID}
          className="icon-btn"
        >
          <SlidersHorizontal aria-hidden="true" />
        </button>
      </header>

      {/* Main Content Area (Animation) - Dynamic Width */}
      <main
        ref={mainRef}
        id={MAIN_ID}
        inert={isMobileDrawerOpen}
        className="relative isolate flex flex-col items-center justify-center p-4 lg:p-10 flex-1 min-h-0 md:flex-none md:h-full w-full md:w-[min(var(--left-w),calc(100%-24rem))] order-2 md:order-1 overflow-hidden"
        style={{ "--left-w": `${leftPanelWidth}%` } as React.CSSProperties}
      >
        {/* Backdrop: a soft primary glow that drifts slowly */}
        <div
          aria-hidden="true"
          className="absolute inset-0 -z-10 pointer-events-none motion-safe:animate-drift bg-[radial-gradient(closest-side,color-mix(in_srgb,var(--color-primary)_14%,transparent),transparent)]"
        />

        {/* The circle takes the free space, so the strip below never covers it */}
        <div className="flex-1 min-h-0 w-full flex items-center justify-center">
          <div className="transform scale-75 md:scale-90 lg:scale-100 xl:scale-110 transition-transform duration-500 motion-safe:animate-fade-scale">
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
            circle needs all the room. */}
        <div className="shrink-0 flex flex-col items-center gap-3 pointer-events-none [@media(max-height:560px)]:hidden">
          <ol
            aria-label={`${currentProtocol.name} phases`}
            className="flex flex-wrap justify-center gap-1.5"
          >
            {activePhases.map((p) => {
              const current = inSession && p === phase;
              return (
                <li
                  key={p}
                  aria-current={current ? "step" : undefined}
                  className={`flex items-center gap-2 h-8 pl-2.5 pr-3 rounded-full border text-sm transition-colors duration-300 ${
                    current
                      ? "border-transparent bg-surface-high text-on-surface font-medium"
                      : "border-outline-subtle text-on-surface-dim"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`size-2 rounded-full transition-opacity duration-300 ${PHASE_DOT[p]} ${current ? "" : "opacity-50"}`}
                  />
                  {PHASE_LABELS[p]}
                  <span className="tabular-nums">
                    {currentProtocol.durations[p]}s
                  </span>
                </li>
              );
            })}
          </ol>
          <p className="h-5 text-sm text-on-surface-dim text-center">
            {cycles > 0 ? (
              `${cycles} ${cycles === 1 ? "cycle" : "cycles"} done`
            ) : inSession ? null : (
              <>
                Tap the lungs
                <span className="hidden md:inline"> or press Space</span> to
                begin
              </>
            )}
          </p>
        </div>
      </main>

      {/* Draggable Handle (Desktop Only). The ::before pseudo-element widens
          the hit area to 20px without changing the visual. */}
      <div
        ref={handleRef}
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize panels"
        aria-controls={MAIN_ID}
        aria-valuenow={Math.round(leftPanelWidth)}
        aria-valuemin={MIN_LEFT_W}
        aria-valuemax={Math.round(maxLeftW())}
        tabIndex={0}
        className="group relative hidden md:flex items-center justify-center w-px z-50 cursor-col-resize touch-none before:absolute before:inset-y-0 before:-inset-x-2.5 bg-outline-subtle hover:bg-primary active:bg-primary transition-colors order-1"
        onPointerDown={handlePointerDown}
        onKeyDown={handleSeparatorKeyDown}
      >
        <div className="absolute left-1/2 -translate-x-1/2 h-10 w-1.5 rounded-full bg-outline-subtle group-hover:bg-primary group-active:bg-primary transition-colors" />
      </div>

      {/* Sidebar / Drawer - Takes remaining space */}
      <div
        ref={drawerRef}
        id={DRAWER_ID}
        tabIndex={isMobileDrawerOpen ? -1 : undefined}
        // Off-screen on mobile when closed, so keep its controls out of the tab order
        inert={!sidebarOpen && !isDesktop}
        role={isMobileDrawerOpen ? "dialog" : undefined}
        aria-modal={isMobileDrawerOpen ? true : undefined}
        aria-label={isMobileDrawerOpen ? "Settings" : undefined}
        className={`
            fixed md:static inset-y-0 right-0 z-[60] md:z-auto outline-hidden
            w-[min(88vw,26rem)] md:w-auto md:flex-1 md:min-w-0
            transform transition-transform duration-300 ease-out-expo motion-reduce:transition-none
            ${sidebarOpen ? "translate-x-0" : "translate-x-full md:translate-x-0"}
            bg-surface border-l border-outline-subtle md:border-l-0
            order-1 md:order-2 h-full flex flex-col
        `}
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
          palette={palette}
          setPalette={setPalette}
          darkMode={darkMode}
          toggleDarkMode={() => setDarkMode((d) => !d)}
          onCloseMobile={() => setSidebarOpen(false)}
        />
      </div>

      {/* Overlay for mobile sidebar */}
      {isMobileDrawerOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-[55]"
          onClick={() => setSidebarOpen(false)}
        />
      )}
    </div>
  );
}
