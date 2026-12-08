import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, type AppStateStatus } from 'react-native';

export type TimestampRestTimerState = {
  remainingSec: number;
  isRunning: boolean;
  isPaused: boolean;
  isComplete: boolean;
  totalDurationSec: number;
};

type Options = {
  onComplete?: () => void;
};

/**
 * Elapsed-time rest timer: stores end timestamp instead of ticking purely on setInterval.
 */
export function useTimestampRestTimer({ onComplete }: Options = {}) {
  const [remainingSec, setRemainingSec] = useState(0);
  const [isRunning, setIsRunning] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [isComplete, setIsComplete] = useState(false);
  const [totalDurationSec, setTotalDurationSec] = useState(0);

  const endAtMsRef = useRef<number | null>(null);
  const pausedRemainingRef = useRef(0);
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const completedRef = useRef(false);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const clearTick = () => {
    if (tickRef.current) {
      clearInterval(tickRef.current);
      tickRef.current = null;
    }
  };

  const fireCompleteOnce = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    clearTick();
    endAtMsRef.current = null;
    setIsRunning(false);
    setIsPaused(false);
    setIsComplete(true);
    setRemainingSec(0);
    onCompleteRef.current?.();
  }, []);

  const syncRemainingFromClock = useCallback(() => {
    const endAt = endAtMsRef.current;
    if (endAt == null) return;
    const left = Math.max(0, Math.ceil((endAt - Date.now()) / 1000));
    setRemainingSec(left);
    if (left <= 0) fireCompleteOnce();
  }, [fireCompleteOnce]);

  const startTicking = useCallback(() => {
    clearTick();
    tickRef.current = setInterval(syncRemainingFromClock, 250);
  }, [syncRemainingFromClock]);

  const start = useCallback(
    (durationSec: number) => {
      completedRef.current = false;
      const d = Math.max(0, Math.round(durationSec));
      setTotalDurationSec(d);
      setIsComplete(false);
      if (d <= 0) {
        setRemainingSec(0);
        setIsRunning(false);
        setIsPaused(false);
        endAtMsRef.current = null;
        fireCompleteOnce();
        return;
      }
      endAtMsRef.current = Date.now() + d * 1000;
      pausedRemainingRef.current = 0;
      setIsRunning(true);
      setIsPaused(false);
      setRemainingSec(d);
      startTicking();
    },
    [fireCompleteOnce, startTicking],
  );

  const pause = useCallback(() => {
    if (!isRunning || isPaused || endAtMsRef.current == null) return;
    const left = Math.max(0, Math.ceil((endAtMsRef.current - Date.now()) / 1000));
    pausedRemainingRef.current = left;
    endAtMsRef.current = null;
    clearTick();
    setIsPaused(true);
    setIsRunning(false);
    setRemainingSec(left);
  }, [isPaused, isRunning]);

  const resume = useCallback(() => {
    if (!isPaused) return;
    const left = Math.max(1, pausedRemainingRef.current);
    endAtMsRef.current = Date.now() + left * 1000;
    setIsPaused(false);
    setIsRunning(true);
    setRemainingSec(left);
    startTicking();
  }, [isPaused, startTicking]);

  const addSeconds = useCallback(
    (delta: number) => {
      const add = Math.max(0, Math.round(delta));
      if (add === 0) return;
      if (endAtMsRef.current != null && isRunning) {
        endAtMsRef.current += add * 1000;
        setTotalDurationSec((t) => t + add);
        syncRemainingFromClock();
        return;
      }
      const base = isPaused ? pausedRemainingRef.current : remainingSec;
      const next = base + add;
      pausedRemainingRef.current = next;
      setRemainingSec(next);
      setTotalDurationSec((t) => t + add);
    },
    [isPaused, isRunning, remainingSec, syncRemainingFromClock],
  );

  const skip = useCallback(() => {
    clearTick();
    endAtMsRef.current = null;
    pausedRemainingRef.current = 0;
    completedRef.current = true;
    setIsRunning(false);
    setIsPaused(false);
    setIsComplete(false);
    setRemainingSec(0);
  }, []);

  const reset = useCallback(() => {
    clearTick();
    endAtMsRef.current = null;
    pausedRemainingRef.current = 0;
    completedRef.current = false;
    setIsRunning(false);
    setIsPaused(false);
    setIsComplete(false);
    setRemainingSec(0);
    setTotalDurationSec(0);
  }, []);

  useEffect(() => {
    const onAppState = (next: AppStateStatus) => {
      if (next === 'active') syncRemainingFromClock();
    };
    const sub = AppState.addEventListener('change', onAppState);
    return () => sub.remove();
  }, [syncRemainingFromClock]);

  useEffect(() => () => clearTick(), []);

  return {
    remainingSec,
    isRunning,
    isPaused,
    isComplete,
    totalDurationSec,
    start,
    pause,
    resume,
    addSeconds,
    skip,
    reset,
  };
}