"use client";

import { useState, useRef, useEffect, useCallback } from "react";

export const MIN_LOADING_MS = 350;
export const MAX_ANIMATION_MS = 1000;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Framework-agnostic controller for a timed loading lifecycle:
 * - Immediate "animating" phase on start
 * - Minimum visual display (~350ms) to avoid flicker on fast responses
 * - Maximum 1000ms animation cap: switches to "still_processing" while
 *   keeping the real async operation running and duplicate calls blocked.
 */
export function createTimedRunner({
  minDurationMs = MIN_LOADING_MS,
  maxAnimationMs = MAX_ANIMATION_MS,
  allowSupersede = false,
  onPhaseChange,
} = {}) {
  let phase = "idle";
  let pending = false;
  let runCounter = 0;
  let active = true;
  let maxTimer = null;

  const emit = (nextPhase) => {
    phase = nextPhase;
    if (active && typeof onPhaseChange === "function") {
      onPhaseChange(nextPhase);
    }
  };

  const clearMaxTimer = () => {
    if (maxTimer) {
      clearTimeout(maxTimer);
      maxTimer = null;
    }
  };

  return {
    getPhase: () => phase,
    isPending: () => pending,
    activate: () => {
      active = true;
    },
    dispose: () => {
      active = false;
      clearMaxTimer();
    },
    reset: () => {
      clearMaxTimer();
      runCounter += 1;
      pending = false;
      emit("idle");
    },
    run: async (asyncFn) => {
      if (!allowSupersede && pending) return undefined;
      const currentRunId = ++runCounter;
      pending = true;

      clearMaxTimer();
      const startedAt = Date.now();
      emit("animating");

      maxTimer = setTimeout(() => {
        maxTimer = null;
        if (active && pending && runCounter === currentRunId) {
          emit("still_processing");
        }
      }, maxAnimationMs);

      try {
        return await asyncFn();
      } finally {
        if (runCounter === currentRunId) {
          const elapsed = Date.now() - startedAt;
          const remaining = Math.max(0, minDurationMs - elapsed);
          if (remaining > 0) {
            await sleep(remaining);
          }
          if (runCounter === currentRunId) {
            clearMaxTimer();
            pending = false;
            emit("idle");
          }
        }
      }
    },
  };
}

/**
 * Framework-agnostic keyed controller for independent concurrent row/button actions.
 */
export function createKeyedTimedRunner({
  minDurationMs = MIN_LOADING_MS,
  maxAnimationMs = MAX_ANIMATION_MS,
  onPhasesChange,
} = {}) {
  let phases = {};
  const pendingKeys = new Set();
  const timers = new Map();
  let active = true;

  const emit = (nextPhases) => {
    phases = nextPhases;
    if (active && typeof onPhasesChange === "function") {
      onPhasesChange(nextPhases);
    }
  };

  const clearKeyTimer = (key) => {
    const existing = timers.get(key);
    if (existing) {
      clearTimeout(existing);
      timers.delete(key);
    }
  };

  return {
    getPhases: () => phases,
    getPhase: (key) => (key ? phases[key] || "idle" : "idle"),
    isPending: (key) => Boolean(key && pendingKeys.has(key)),
    activate: () => {
      active = true;
    },
    dispose: () => {
      active = false;
      for (const timer of timers.values()) {
        clearTimeout(timer);
      }
      timers.clear();
    },
    run: async (key, asyncFn) => {
      if (!key || pendingKeys.has(key)) return undefined;
      pendingKeys.add(key);

      clearKeyTimer(key);
      const startedAt = Date.now();
      emit({ ...phases, [key]: "animating" });

      const timer = setTimeout(() => {
        timers.delete(key);
        if (active && pendingKeys.has(key) && phases[key] === "animating") {
          emit({ ...phases, [key]: "still_processing" });
        }
      }, maxAnimationMs);
      timers.set(key, timer);

      try {
        return await asyncFn();
      } finally {
        const elapsed = Date.now() - startedAt;
        const remaining = Math.max(0, minDurationMs - elapsed);
        if (remaining > 0) {
          await sleep(remaining);
        }
        clearKeyTimer(key);
        pendingKeys.delete(key);
        if (key in phases) {
          const next = { ...phases };
          delete next[key];
          emit(next);
        }
      }
    },
  };
}

/**
 * Manages an async action's loading lifecycle with:
 * - Immediate visual feedback on start ("animating")
 * - Minimum visual display (~350ms) to avoid flicker on fast responses
 * - Maximum 1000ms animation cap: transitions to "still_processing" while
 *   keeping the real async request alive and the control disabled.
 */
export function useTimedLoading({
  minDurationMs = MIN_LOADING_MS,
  maxAnimationMs = MAX_ANIMATION_MS,
  allowSupersede = false,
} = {}) {
  const [phase, setPhase] = useState("idle");
  const runnerRef = useRef(null);

  const getRunner = useCallback(() => {
    if (runnerRef.current == null) {
      runnerRef.current = createTimedRunner({
        minDurationMs,
        maxAnimationMs,
        allowSupersede,
        onPhaseChange: setPhase,
      });
    }
    return runnerRef.current;
  }, [allowSupersede, maxAnimationMs, minDurationMs]);

  useEffect(() => {
    const runner = getRunner();
    runner.activate();
    return () => {
      runner.dispose();
    };
  }, [getRunner]);

  const run = useCallback((asyncFn) => getRunner().run(asyncFn), [getRunner]);
  const reset = useCallback(() => getRunner().reset(), [getRunner]);

  return {
    phase,
    isPending: phase !== "idle",
    isAnimating: phase === "animating",
    isStillProcessing: phase === "still_processing",
    run,
    reset,
  };
}

/**
 * Manages independent loading states keyed by an arbitrary string ID
 * (e.g., per table row, per claim card, or per button action) so
 * multiple controls on the same page never interfere with each other.
 */
export function useKeyedTimedLoading({
  minDurationMs = MIN_LOADING_MS,
  maxAnimationMs = MAX_ANIMATION_MS,
} = {}) {
  const [phases, setPhases] = useState({});
  const runnerRef = useRef(null);

  const getRunner = useCallback(() => {
    if (runnerRef.current == null) {
      runnerRef.current = createKeyedTimedRunner({
        minDurationMs,
        maxAnimationMs,
        onPhasesChange: setPhases,
      });
    }
    return runnerRef.current;
  }, [maxAnimationMs, minDurationMs]);

  useEffect(() => {
    const runner = getRunner();
    runner.activate();
    return () => {
      runner.dispose();
    };
  }, [getRunner]);

  const getPhase = useCallback(
    (key) => (key ? phases[key] || "idle" : "idle"),
    [phases]
  );

  const isPending = useCallback(
    (key) => Boolean(key && phases[key] && phases[key] !== "idle"),
    [phases]
  );

  const run = useCallback(
    (key, asyncFn) => getRunner().run(key, asyncFn),
    [getRunner]
  );

  return {
    phases,
    getPhase,
    isPending,
    isAnyPending: Object.keys(phases).length > 0,
    run,
  };
}

/**
 * Caps a boolean-driven loading state's visual animation at maxAnimationMs (1s).
 * Transitions from "animating" to "still_processing" if active > 1s.
 */
export function useTimedPhase(active, { maxAnimationMs = MAX_ANIMATION_MS } = {}) {
  const [timedOut, setTimedOut] = useState(false);

  useEffect(() => {
    if (!active) {
      setTimedOut(false);
      return;
    }

    setTimedOut(false);
    const timer = setTimeout(() => {
      setTimedOut(true);
    }, maxAnimationMs);

    return () => clearTimeout(timer);
  }, [active, maxAnimationMs]);

  if (!active) return "idle";
  return timedOut ? "still_processing" : "animating";
}
