"use client";

import { useCallback, useEffect, useState, useRef } from "react";

// ─────────────────────────────────────────────────────────────────────────────
// Constants & Types
// ─────────────────────────────────────────────────────────────────────────────

const DURATIONS = [15, 30, 45, 60, 75] as const;
type Duration = (typeof DURATIONS)[number];
type TimersState = Partial<Record<Duration, number | null>>;

const TILE_SHADOW_IDLE = "0 2px 8px rgba(0,0,0,0.04), 0 1px 2px rgba(0,0,0,0.02)";
const TILE_SHADOW_ACTIVE = "0 4px 12px rgba(0,0,0,0.08), 0 2px 4px rgba(0,0,0,0.04)";
const TILE_SHADOW_PRESSED = "inset 0 2px 4px rgba(0,0,0,0.1), 0 1px 2px rgba(0,0,0,0.04)";
const KHAKI = "#c4a574";
const DARK_KHAKI = "#8b7355";
const MILITARY_GREEN = "#4a5d23";
const RESET_ANIMATION_DURATION = 600;
const VIBRATION_PATTERN_TIMER_COMPLETE = [200, 100, 200];
const VIBRATION_DURATION_RESET = 100;

// ─────────────────────────────────────────────────────────────────────────────
// Utility Functions
// ─────────────────────────────────────────────────────────────────────────────

function formatTime(seconds: number): string {
  return `:${String(seconds).padStart(2, "0")}`;
}

function formatTimeManual(totalSeconds: number): string {
  if (totalSeconds >= 60) {
    const m = Math.floor(totalSeconds / 60);
    const s = totalSeconds % 60;
    return `${m}:${String(s).padStart(2, "0")}`;
  }
  return `:${String(totalSeconds).padStart(2, "0")}`;
}

function vibrate(pattern: number | number[], audioEnabled: boolean = true): void {
  if (typeof window !== "undefined" && window.navigator.vibrate && audioEnabled) {
    window.navigator.vibrate(pattern);
  }
}

// Shared audio context for iOS compatibility
let sharedAudioContext: AudioContext | null = null;

function initializeAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  
  if (!sharedAudioContext) {
    try {
      const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioContextClass) return null;
      sharedAudioContext = new AudioContextClass();
    } catch (error) {
      console.error('Error creating audio context:', error);
      return null;
    }
  }
  
  return sharedAudioContext;
}

function playTrumpetSound(audioEnabled: boolean = true, audioContext?: AudioContext | null): void {
  if (typeof window === "undefined" || !audioEnabled) {
    console.log('Audio disabled or window undefined');
    return;
  }
  
  const ctx = audioContext || sharedAudioContext;
  if (!ctx) {
    console.log('No audio context available');
    return;
  }
  
  console.log('Playing trumpet sound, context state:', ctx.state);
  
  // Ensure context is running before playing
  const ensureRunning = async () => {
    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
        console.log('Audio context resumed');
      } catch (error) {
        console.error('Error resuming audio context:', error);
        return;
      }
    }
    
    try {
      const now = ctx.currentTime;
      
      // Create oscillator for trumpet-like sound
      const createTone = (frequency: number, startTime: number, duration: number) => {
        const oscillator = ctx.createOscillator();
        const gainNode = ctx.createGain();
        
        oscillator.type = 'sawtooth';
        oscillator.frequency.setValueAtTime(frequency, now + startTime);
        
        // Add some vibrato for trumpet effect
        const vibrato = ctx.createOscillator();
        const vibratoGain = ctx.createGain();
        vibrato.type = 'sine';
        vibrato.frequency.setValueAtTime(5, now + startTime); // 5Hz vibrato
        vibratoGain.gain.setValueAtTime(3, now + startTime); // 3Hz frequency modulation
        vibrato.connect(vibratoGain);
        vibratoGain.connect(oscillator.frequency);
        
        // Envelope for attack and decay - much louder
        gainNode.gain.setValueAtTime(0, now + startTime);
        gainNode.gain.linearRampToValueAtTime(0.8, now + startTime + 0.05); // Very loud
        gainNode.gain.exponentialRampToValueAtTime(0.4, now + startTime + duration * 0.7);
        gainNode.gain.exponentialRampToValueAtTime(0.01, now + startTime + duration);
        
        oscillator.connect(gainNode);
        gainNode.connect(ctx.destination);
        
        oscillator.start(now + startTime);
        oscillator.stop(now + startTime + duration);
        vibrato.start(now + startTime);
        vibrato.stop(now + startTime + duration);
      };
      
      // First burst
      createTone(440, 0, 0.25); // A4 note, longer
      createTone(523.25, 0.05, 0.2); // C5 note for harmony
      
      // Second burst (double burst)
      createTone(440, 0.3, 0.25);
      createTone(523.25, 0.35, 0.2);
      
      console.log('Trumpet sound started');
    } catch (error) {
      console.error('Error playing trumpet sound:', error);
    }
  };
  
  ensureRunning();
}

type LoopCountsState = Partial<Record<Duration, number>>;

function getNextTimers(
  prev: TimersState, 
  pausedDuration: Duration | null, 
  audioEnabled: boolean, 
  audioContext: AudioContext | null | undefined,
  loopEnabled: boolean,
  loopCountsRef: React.MutableRefObject<LoopCountsState>
): { timers: TimersState; loopCountsUpdate?: LoopCountsState } | null {
  let changed = false;
  const next: TimersState = {};
  let loopCountsUpdate: LoopCountsState | undefined;
  
  for (const d of DURATIONS) {
    const v = prev[d];
    if (typeof v === "number" && v > 0) {
      // Don't decrement if this timer is paused
      if (d === pausedDuration) {
        next[d] = v;
      } else {
        const newValue = v - 1;
        if (newValue === 0) {
          // Timer expired - play sound/vibration
          vibrate(VIBRATION_PATTERN_TIMER_COMPLETE, audioEnabled);
          playTrumpetSound(audioEnabled, audioContext);
          
          // Check if looping is enabled and we haven't reached 99 loops
          if (loopEnabled) {
            const currentLoopCount = loopCountsRef.current[d] || 0;
            if (currentLoopCount < 99) {
              // Restart the timer
              if (!loopCountsUpdate) loopCountsUpdate = { ...loopCountsRef.current };
              loopCountsUpdate[d] = currentLoopCount + 1;
              next[d] = d; // Restart at full duration
            } else {
              // Reached max loops, reset to null
              if (!loopCountsUpdate) loopCountsUpdate = { ...loopCountsRef.current };
              delete loopCountsUpdate[d];
              next[d] = null;
            }
          } else {
            // Not looping, reset to null
            next[d] = null;
          }
        } else {
          next[d] = newValue;
        }
        changed = true;
      }
    } else {
      next[d] = v;
    }
  }
  
  if (!changed) return null;
  
  return {
    timers: { ...prev, ...next },
    loopCountsUpdate
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Components
// ─────────────────────────────────────────────────────────────────────────────

interface TimerTileProps {
  duration: Duration;
  remaining: number | null;
  onStart: (duration: Duration) => void;
  onTogglePause: (duration: Duration) => void;
  onReset: (duration: Duration) => void;
  isPaused: boolean;
}

function TimerTile({ duration, remaining, onStart, onTogglePause, onReset, isPaused }: TimerTileProps) {
  const [isPressed, setIsPressed] = useState(false);
  const active = remaining != null;
  const display = active ? formatTime(remaining) : formatTime(duration);

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (active) {
      onTogglePause(duration);
    } else {
      onStart(duration);
    }
  };

  const handleResetClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    onReset(duration);
  };

  const handleMouseDown = () => {
    setIsPressed(true);
  };

  const handleMouseUp = () => {
    setIsPressed(false);
  };

  const handleMouseLeave = () => {
    setIsPressed(false);
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      onMouseDown={handleMouseDown}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseLeave}
      className={`
        relative flex flex-col items-center justify-center transition-all duration-150 ease-out
        w-full h-full overflow-hidden
        ${isPressed ? "translate-y-[1px]" : ""}
        ${active && isPaused ? "animate-tile-blink-bg" : ""}
      `}
      style={{
        border: `1px solid ${active ? DARK_KHAKI : KHAKI}`,
        ...(active && isPaused ? {} : { background: active ? KHAKI : "transparent" }),
        boxShadow: isPressed
          ? TILE_SHADOW_PRESSED
          : active
            ? TILE_SHADOW_ACTIVE
            : TILE_SHADOW_IDLE,
      }}
    >
      {/* Reset button - simple red circle */}
      {active && (
        <button
          type="button"
          onClick={handleResetClick}
          className="absolute top-1 right-1 sm:top-1.5 sm:right-1.5 z-20 rounded-full transition-all duration-150 ease-out active:translate-y-[1px]"
          style={{
            width: '20px',
            height: '20px',
            background: '#ff0000',
            border: 'none',
            boxShadow: TILE_SHADOW_IDLE
          }}
          aria-label="Reset Timer"
        />
      )}
      
      <span
        className="relative z-10 tabular-nums font-bold leading-none tracking-tighter tile-number"
        style={{
          color: active ? '#000000' : DARK_KHAKI
        }}
      >
        {display}
      </span>
    </button>
  );
}

// Manual timer tile: [ minus | display/start | plus ] in 15s steps
const MANUAL_STEP = 15;

interface ManualTimerTileProps {
  manualDuration: number;
  manualRemaining: number | null;
  pausedManual: boolean;
  onAdjust: (delta: number) => void;
  onStartManual: () => void;
  onTogglePauseManual: () => void;
  onResetManual: () => void;
}

function ManualTimerTile({
  manualDuration,
  manualRemaining,
  pausedManual,
  onAdjust,
  onStartManual,
  onTogglePauseManual,
  onResetManual,
}: ManualTimerTileProps) {
  const [minusPressed, setMinusPressed] = useState(false);
  const [plusPressed, setPlusPressed] = useState(false);
  const [centerPressed, setCenterPressed] = useState(false);
  const active = manualRemaining != null;
  const display = active ? formatTimeManual(manualRemaining) : formatTimeManual(manualDuration);

  const handleMinus = (e: React.MouseEvent) => {
    e.stopPropagation();
    onAdjust(-MANUAL_STEP);
  };
  const handlePlus = (e: React.MouseEvent) => {
    e.stopPropagation();
    onAdjust(MANUAL_STEP);
  };
  const handleCenter = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (active) {
      onTogglePauseManual();
    } else {
      onStartManual();
    }
  };

  return (
    <div
      className={`flex w-full h-full overflow-hidden ${active && pausedManual ? "animate-tile-blink-bg" : ""}`}
      style={{
        border: `1px solid ${active ? DARK_KHAKI : KHAKI}`,
        ...(active && pausedManual ? {} : { background: active ? KHAKI : "transparent" }),
        boxShadow: active ? TILE_SHADOW_ACTIVE : TILE_SHADOW_IDLE,
      }}
    >
      {/* Minus */}
      <button
        type="button"
        onClick={handleMinus}
        onMouseDown={() => setMinusPressed(true)}
        onMouseUp={() => setMinusPressed(false)}
        onMouseLeave={() => setMinusPressed(false)}
        disabled={active}
        className="flex-1 flex items-center justify-center min-w-0 transition-all duration-150 ease-out disabled:opacity-60"
        style={{
          background: minusPressed ? "rgba(0,0,0,0.08)" : "transparent",
          borderRight: `1px solid ${active ? DARK_KHAKI : KHAKI}`,
        }}
        aria-label="Decrease 15 seconds"
      >
        <span className="text-2xl sm:text-3xl font-bold leading-none" style={{ color: active ? "#000" : DARK_KHAKI }}>
          −
        </span>
      </button>
      {/* Center: display + start (div to allow inner reset button) */}
      <div
        role="button"
        tabIndex={0}
        onClick={handleCenter}
        onMouseDown={() => setCenterPressed(true)}
        onMouseUp={() => setCenterPressed(false)}
        onMouseLeave={() => setCenterPressed(false)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            if (active) onTogglePauseManual();
            else onStartManual();
          }
        }}
        className="flex-[2] flex flex-col items-center justify-center min-w-0 relative transition-all duration-150 ease-out cursor-pointer"
        style={{
          background: centerPressed ? "rgba(0,0,0,0.08)" : "transparent",
          borderRight: `1px solid ${active ? DARK_KHAKI : KHAKI}`,
        }}
      >
        {active && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onResetManual();
            }}
            className="absolute top-1 right-1 sm:top-1.5 sm:right-1.5 z-20 rounded-full transition-all duration-150 ease-out active:translate-y-[1px]"
            style={{
              width: "20px",
              height: "20px",
              background: "#ff0000",
              border: "none",
              boxShadow: TILE_SHADOW_IDLE,
            }}
            aria-label="Reset Timer"
          />
        )}
        <span
          className="tabular-nums font-bold leading-none tracking-tighter tile-number"
          style={{ color: active ? "#000000" : DARK_KHAKI }}
        >
          {display}
        </span>
      </div>
      {/* Plus */}
      <button
        type="button"
        onClick={handlePlus}
        onMouseDown={() => setPlusPressed(true)}
        onMouseUp={() => setPlusPressed(false)}
        onMouseLeave={() => setPlusPressed(false)}
        disabled={active}
        className="flex-1 flex items-center justify-center min-w-0 transition-all duration-150 ease-out disabled:opacity-60"
        style={{
          background: plusPressed ? "rgba(0,0,0,0.08)" : "transparent",
        }}
        aria-label="Increase 15 seconds"
      >
        <span className="text-2xl sm:text-3xl font-bold leading-none" style={{ color: active ? "#000" : DARK_KHAKI }}>
          +
        </span>
      </button>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Main Component
// ─────────────────────────────────────────────────────────────────────────────

export default function Home() {
  const [timers, setTimers] = useState<TimersState>(() =>
    Object.fromEntries(DURATIONS.map((d) => [d, null]))
  );
  const [pausedTimer, setPausedTimer] = useState<Duration | null>(null);
  const [isResetting, setIsResetting] = useState(false);
  const [audioEnabled, setAudioEnabled] = useState(true);
  const [loopEnabled, setLoopEnabled] = useState(false);
  const [loopCounts, setLoopCounts] = useState<LoopCountsState>({});
  const [manualDuration, setManualDuration] = useState(90);
  const [manualRemaining, setManualRemaining] = useState<number | null>(null);
  const [pausedManual, setPausedManual] = useState(false);
  
  // Use refs for immediate state access in interval
  const pausedTimerRef = useRef<Duration | null>(null);
  const audioEnabledRef = useRef<boolean>(true);
  const loopEnabledRef = useRef<boolean>(false);
  const loopCountsRef = useRef<LoopCountsState>({});
  const audioContextRef = useRef<AudioContext | null>(null);
  const manualRemainingRef = useRef<number | null>(null);
  const pausedManualRef = useRef<boolean>(false);

  const activeTimer = (() => {
    const d = DURATIONS.find((dur) => (timers[dur] ?? 0) > 0);
    return d ? { duration: d, remaining: timers[d] ?? 0 } : null;
  })();

  // Check if any timer is in final countdown (3, 2, 1, or 0 seconds)
  const isCountdown =
    (activeTimer && activeTimer.remaining <= 3 && activeTimer.remaining >= 0) ||
    (manualRemaining != null && manualRemaining <= 3 && manualRemaining >= 0);

  const startTimer = useCallback((dur: Duration) => {
    // Initialize audio context on first user interaction (required for iOS)
    if (!audioContextRef.current) {
      const ctx = initializeAudioContext();
      if (ctx) {
        audioContextRef.current = ctx;
        // Resume if suspended
        if (ctx.state === 'suspended') {
          ctx.resume().catch((error) => {
            console.error('Error resuming audio context:', error);
          });
        }
      }
    }
    
    pausedTimerRef.current = null;
    setPausedTimer(null);
    manualRemainingRef.current = null;
    pausedManualRef.current = false;
    setManualRemaining(null);
    setPausedManual(false);
    // Reset loop count when starting a new timer
    setLoopCounts((prev) => {
      const newCounts = { ...prev };
      delete newCounts[dur];
      return newCounts;
    });
    setTimers((prev) => ({
      ...Object.fromEntries(DURATIONS.map((d) => [d, null])),
      [dur]: prev[dur] === dur ? null : dur,
    }));
  }, []);

  const handleTogglePause = useCallback((dur: Duration) => {
    // Initialize audio context on user interaction (required for iOS)
    if (!audioContextRef.current) {
      const ctx = initializeAudioContext();
      if (ctx) {
        audioContextRef.current = ctx;
        if (ctx.state === 'suspended') {
          ctx.resume().catch((error) => {
            console.error('Error resuming audio context:', error);
          });
        }
      }
    }
    
    const newPausedState = pausedTimerRef.current === dur ? null : dur;
    pausedTimerRef.current = newPausedState;
    setPausedTimer(newPausedState);
  }, []);

  const handleResetTimer = useCallback((dur: Duration) => {
    pausedTimerRef.current = null;
    setPausedTimer(null);
    // Reset loop count when manually resetting
    setLoopCounts((prev) => {
      const newCounts = { ...prev };
      delete newCounts[dur];
      return newCounts;
    });
    setTimers((prev) => ({
      ...prev,
      [dur]: null
    }));
  }, []);

  const startManualTimer = useCallback(() => {
    if (!audioContextRef.current) {
      const ctx = initializeAudioContext();
      if (ctx) {
        audioContextRef.current = ctx;
        if (ctx.state === 'suspended') {
          ctx.resume().catch((error) => console.error('Error resuming audio context:', error));
        }
      }
    }
    pausedTimerRef.current = null;
    setPausedTimer(null);
    setTimers(Object.fromEntries(DURATIONS.map((d) => [d, null])));
    setLoopCounts({});
    manualRemainingRef.current = manualDuration;
    pausedManualRef.current = false;
    setManualRemaining(manualDuration);
    setPausedManual(false);
  }, [manualDuration]);

  const handleTogglePauseManual = useCallback(() => {
    const newPaused = !pausedManualRef.current;
    pausedManualRef.current = newPaused;
    setPausedManual(newPaused);
  }, []);

  const resetManualTimer = useCallback(() => {
    manualRemainingRef.current = null;
    pausedManualRef.current = false;
    setManualRemaining(null);
    setPausedManual(false);
  }, []);

  const handleReset = useCallback((e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    // Initialize audio context on user interaction (required for iOS)
    if (!audioContextRef.current) {
      const ctx = initializeAudioContext();
      if (ctx) {
        audioContextRef.current = ctx;
        if (ctx.state === 'suspended') {
          ctx.resume().catch((error) => {
            console.error('Error resuming audio context:', error);
          });
        }
      }
    }
    setIsResetting(true);
    vibrate(VIBRATION_DURATION_RESET, audioEnabledRef.current);
    pausedTimerRef.current = null;
    manualRemainingRef.current = null;
    pausedManualRef.current = false;
    setLoopCounts({}); // Reset all loop counts
    setTimers(Object.fromEntries(DURATIONS.map((d) => [d, null])));
    setPausedTimer(null);
    setManualRemaining(null);
    setPausedManual(false);
    setTimeout(() => setIsResetting(false), 400);
  }, []);

  // Sync refs with state for UI updates
  useEffect(() => {
    pausedTimerRef.current = pausedTimer;
  }, [pausedTimer]);

  useEffect(() => {
    audioEnabledRef.current = audioEnabled;
  }, [audioEnabled]);

  useEffect(() => {
    loopEnabledRef.current = loopEnabled;
  }, [loopEnabled]);

  useEffect(() => {
    loopCountsRef.current = loopCounts;
  }, [loopCounts]);

  useEffect(() => {
    manualRemainingRef.current = manualRemaining;
  }, [manualRemaining]);
  useEffect(() => {
    pausedManualRef.current = pausedManual;
  }, [pausedManual]);

  useEffect(() => {
    const interval = setInterval(() => {
      setTimers((prev) => {
        const result = getNextTimers(
          prev,
          pausedTimerRef.current,
          audioEnabledRef.current,
          audioContextRef.current,
          loopEnabledRef.current,
          loopCountsRef
        );
        if (result) {
          if (result.loopCountsUpdate !== undefined) {
            setLoopCounts(result.loopCountsUpdate);
          }
          return result.timers;
        }
        return prev;
      });
      // Tick manual timer
      const manual = manualRemainingRef.current;
      if (typeof manual === "number" && manual > 0 && !pausedManualRef.current) {
        const next = manual - 1;
        if (next === 0) {
          vibrate(VIBRATION_PATTERN_TIMER_COMPLETE, audioEnabledRef.current);
          playTrumpetSound(audioEnabledRef.current, audioContextRef.current);
          manualRemainingRef.current = null;
          setManualRemaining(null);
        } else {
          manualRemainingRef.current = next;
          setManualRemaining(next);
        }
      }
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  return (
    <div
      className={`relative overflow-hidden bg-black ${
        isCountdown ? 'animate-countdown-flash' : ''
      }`}
      style={{ 
        minHeight: '100dvh',
        maxHeight: '100dvh',
        height: '100dvh'
      }}
    >
      <main 
        className="relative z-10 flex flex-col w-full overflow-hidden" 
        style={{ 
          paddingLeft: '0.5rem', 
          paddingRight: '0.5rem',
          height: '100dvh',
          maxHeight: '100dvh'
        }}
      >
        {/* Top Nav Container */}
        <nav 
          className="flex items-center justify-between py-2 sm:py-3 flex-shrink-0"
          style={{
            borderBottom: `1px solid ${KHAKI}20`,
            paddingLeft: '0.5rem',
            paddingRight: '0.5rem'
          }}
        >
          {/* Logo and Text */}
          <div className="flex items-center gap-1.5 sm:gap-2">
            <img
              src="/movement-timer.svg?v=5"
              alt="Monkey Timer Logo"
              className="h-8 sm:h-10 w-auto"
            />
            <span
              className="tabular-nums font-bold leading-none tracking-tighter logo-text"
              style={{
                color: '#d4af37',
                fontFamily: 'var(--font-big-shoulders-display)'
              }}
            >
              MONKEY TIMER
            </span>
          </div>

          {/* Controls */}
          <div className="flex items-center gap-2 sm:gap-3">
            {/* Audio Toggle Switch - square same size as reset */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                // Initialize audio context on user interaction (required for iOS)
                if (!audioContextRef.current) {
                  const ctx = initializeAudioContext();
                  if (ctx) {
                    audioContextRef.current = ctx;
                    if (ctx.state === 'suspended') {
                      ctx.resume().catch((error) => {
                        console.error('Error resuming audio context:', error);
                      });
                    }
                  }
                }
                setAudioEnabled((prev) => !prev);
              }}
              className="relative w-8 h-8 sm:w-10 sm:h-10 flex items-center justify-center transition-all duration-150 ease-out active:translate-y-[1px]"
              style={{
                border: `1px solid ${KHAKI}`,
                background: audioEnabled ? KHAKI : 'transparent',
                boxShadow: TILE_SHADOW_IDLE
              }}
              aria-label={audioEnabled ? "Disable Audio" : "Enable Audio"}
            >
              {/* Corner brackets */}
              <div className="absolute top-0.5 left-0.5 w-2 h-2 sm:w-2.5 sm:h-2.5 border-t border-l" style={{ borderColor: KHAKI }} />
              <div className="absolute top-0.5 right-0.5 w-2 h-2 sm:w-2.5 sm:h-2.5 border-t border-r" style={{ borderColor: KHAKI }} />
              <div className="absolute bottom-0.5 left-0.5 w-2 h-2 sm:w-2.5 sm:h-2.5 border-b border-l" style={{ borderColor: KHAKI }} />
              <div className="absolute bottom-0.5 right-0.5 w-2 h-2 sm:w-2.5 sm:h-2.5 border-b border-r" style={{ borderColor: KHAKI }} />
              {/* Speaker icon */}
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="w-3.5 h-3.5 sm:w-4 sm:h-4 transition-colors duration-300"
                style={{ color: audioEnabled ? DARK_KHAKI : KHAKI }}
              >
                <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
              </svg>
            </button>

            {/* Loop Toggle Switch - square same size as reset */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setLoopEnabled((prev) => !prev);
              }}
              className="relative w-8 h-8 sm:w-10 sm:h-10 flex items-center justify-center transition-all duration-150 ease-out active:translate-y-[1px]"
              style={{
                border: `1px solid ${KHAKI}`,
                background: loopEnabled ? KHAKI : 'transparent',
                boxShadow: TILE_SHADOW_IDLE
              }}
              aria-label={loopEnabled ? "Disable Loop" : "Enable Loop"}
            >
              {/* Corner brackets */}
              <div className="absolute top-0.5 left-0.5 w-2 h-2 sm:w-2.5 sm:h-2.5 border-t border-l" style={{ borderColor: KHAKI }} />
              <div className="absolute top-0.5 right-0.5 w-2 h-2 sm:w-2.5 sm:h-2.5 border-t border-r" style={{ borderColor: KHAKI }} />
              <div className="absolute bottom-0.5 left-0.5 w-2 h-2 sm:w-2.5 sm:h-2.5 border-b border-l" style={{ borderColor: KHAKI }} />
              <div className="absolute bottom-0.5 right-0.5 w-2 h-2 sm:w-2.5 sm:h-2.5 border-b border-r" style={{ borderColor: KHAKI }} />
              {/* Loop / repeat icon */}
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="w-3.5 h-3.5 sm:w-4 sm:h-4 transition-colors duration-300"
                style={{ color: loopEnabled ? DARK_KHAKI : KHAKI }}
              >
                <path d="M17 1l4 4-4 4" />
                <path d="M3 11V9a4 4 0 0 1 4-4h14" />
                <path d="M7 23l-4-4 4-4" />
                <path d="M21 13v2a4 4 0 0 1-4 4H3" />
              </svg>
            </button>

            {/* Reset Button - red circle same as tile reset */}
            <button
              type="button"
              onClick={handleReset}
              className="w-8 h-8 sm:w-10 sm:h-10 rounded-full flex items-center justify-center transition-all duration-150 ease-out active:translate-y-[1px]"
              style={{
                background: '#ff0000',
                border: 'none',
                boxShadow: TILE_SHADOW_IDLE
              }}
              aria-label="Reset All Timers"
            >
            </button>
          </div>
        </nav>

        {/* Responsive Grid - ensures all 6 tiles are visible with equal gutters */}
        <div 
          className="grid grid-cols-2 grid-rows-3 flex-1 min-h-0 overflow-hidden" 
          style={{ 
            gap: '0.5rem', 
            padding: '0.5rem',
            paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom))',
            '--tile-height': 'calc((100dvh - 6rem) / 3)'
          } as React.CSSProperties}
        >
          {DURATIONS.map((dur) => (
            <TimerTile
              key={dur}
              duration={dur}
              remaining={timers[dur] ?? null}
              onStart={startTimer}
              onTogglePause={handleTogglePause}
              onReset={handleResetTimer}
              isPaused={pausedTimer === dur}
            />
          ))}
          <ManualTimerTile
            manualDuration={manualDuration}
            manualRemaining={manualRemaining}
            pausedManual={pausedManual}
            onAdjust={(delta) => setManualDuration((s) => Math.max(15, Math.min(99 * 60, s + delta)))}
            onStartManual={startManualTimer}
            onTogglePauseManual={handleTogglePauseManual}
            onResetManual={resetManualTimer}
          />
        </div>
      </main>
    </div>
  );
}