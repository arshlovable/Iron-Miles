import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { fetchFuelLogsInRange, type FuelLogRow } from '../lib/fuel-logs';
import {
  buildFuelRhythm,
  getRhythmHistoryRange,
  localDateKey,
  type FuelRhythmSummary,
  type RhythmLog,
} from '../lib/fuel-rhythm';

type Options = {
  userId?: string | null;
  /** ISO account-creation timestamp (Supabase `user.created_at`). */
  accountCreatedAt?: string | null;
  /** The Fuel tab's live logs for today. Single source of truth for today's count. */
  liveLogs: FuelLogRow[];
};

/**
 * Derives the rolling 7-day Fuel Rhythm.
 *  - Past 6 days: ONE lightweight query (refreshed on focus and when the local date changes).
 *  - Today: the Fuel tab's live logs, so logging/deleting a meal updates instantly with no extra query
 *    and no second counter.
 */
export function useFuelRhythm({ userId, accountCreatedAt, liveLogs }: Options) {
  const [history, setHistory] = useState<RhythmLog[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [todayKey, setTodayKey] = useState(() => localDateKey(new Date()));

  // Never show one account's history to another after a user switch.
  useEffect(() => {
    setHistory([]);
    setLoaded(false);
    setError(false);
  }, [userId]);

  // Keep "today" fresh: refresh on foreground and at the next local midnight.
  useEffect(() => {
    const refresh = () => setTodayKey(localDateKey(new Date()));
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') refresh();
    });
    const now = new Date();
    const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 500);
    const timer = setTimeout(refresh, Math.max(1000, nextMidnight.getTime() - now.getTime()));
    return () => {
      sub.remove();
      clearTimeout(timer);
    };
  }, [todayKey]);

  const load = useCallback(async () => {
    if (!userId) {
      setHistory([]);
      setLoaded(false);
      setError(false);
      return;
    }
    setLoading(true);
    const { start, endExclusive } = getRhythmHistoryRange(new Date());
    const { data, error: err } = await fetchFuelLogsInRange(userId, start, endExclusive);
    setLoading(false);
    if (err) {
      setError(true);
      return;
    }
    setHistory(data);
    setLoaded(true);
    setError(false);
  }, [userId]);

  // Runs on mount, whenever the tab regains focus, and when the local date or user changes.
  useFocusEffect(
    useCallback(() => {
      void load();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [load, todayKey]),
  );

  const summary: FuelRhythmSummary | null = useMemo(() => {
    if (!userId) return null;
    return buildFuelRhythm({
      logs: [...history, ...liveLogs],
      now: new Date(),
      accountCreatedAt,
    });
    // todayKey makes the window roll over at midnight even if no log changed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, history, liveLogs, accountCreatedAt, todayKey]);

  return { summary, ready: loaded, loading, error, reload: load };
}
