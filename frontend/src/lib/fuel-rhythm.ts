import {
  DAILY_MEAL_TARGET,
  computeMealEquivalentTotal,
  countMealsAndSnacks,
  formatMealEquivalentForGauge,
  type FuelLogType,
} from './fuel-logs';

/**
 * Fuel Rhythm: rolling 7-day meal-logging consistency, derived from existing `fuel_logs` rows.
 *
 * Rules (intentionally identical to Today's Fuel):
 *  - A day's count is the gauge's meal-equivalent: meal = 1, snack = 0.5.
 *  - A day is "on target" when that count >= the configured daily target (DAILY_MEAL_TARGET).
 *  - Days are LOCAL calendar days (device timezone), the same convention as getTodayLocalDayBounds().
 *    Dates are built from local year/month/day parts and never parsed from date-only strings,
 *    so a meal can never shift to another day via UTC parsing.
 *
 * Known limitation: the target is a single app-wide constant today, so past days are evaluated
 * against the currently configured target (no historical-target data exists).
 */

export const FUEL_RHYTHM_DAYS = 7;

/** Minimal log shape needed here; `FuelLogRow` satisfies it. */
export type RhythmLog = { id: string; created_at: string; log_type: FuelLogType };

export type RhythmDayStatus = 'complete' | 'partial' | 'empty' | 'before_account';

export type RhythmDay = {
  /** Local calendar date, `YYYY-MM-DD`. */
  dateKey: string;
  weekdayShort: string;
  weekdayLong: string;
  isToday: boolean;
  meals: number;
  snacks: number;
  /** Gauge meal-equivalent (meals + snacks / 2). */
  mealEquivalent: number;
  /** e.g. "2/4" or "2.5/4". */
  progressLabel: string;
  status: RhythmDayStatus;
};

export type FuelRhythmSummary = {
  /** Oldest -> newest; last item is today. */
  days: RhythmDay[];
  daysOnTarget: number;
  totalDays: number;
  target: number;
  /** True when some of the 7 days predate the account and are not counted against the user. */
  hasPreAccountDays: boolean;
  feedback: string;
};

const WEEKDAY_SHORT = ['S', 'M', 'T', 'W', 'T', 'F', 'S'] as const;
const WEEKDAY_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;

const pad2 = (n: number) => String(n).padStart(2, '0');

/** Local calendar date key for an instant, e.g. "2026-12-06". */
export function localDateKey(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/** Local midnight of each of the last `totalDays` days, oldest first, ending with today. DST-safe. */
export function getRhythmDayStarts(now: Date, totalDays: number = FUEL_RHYTHM_DAYS): Date[] {
  const out: Date[] = [];
  for (let i = totalDays - 1; i >= 0; i--) {
    out.push(new Date(now.getFullYear(), now.getMonth(), now.getDate() - i, 0, 0, 0, 0));
  }
  return out;
}

/** Window bounds for the history query: [oldest local midnight, start of today). Today comes from live logs. */
export function getRhythmHistoryRange(
  now: Date,
  totalDays: number = FUEL_RHYTHM_DAYS,
): { start: Date; endExclusive: Date } {
  const starts = getRhythmDayStarts(now, totalDays);
  return { start: starts[0], endExclusive: starts[starts.length - 1] };
}

export function rhythmFeedback(daysOnTarget: number): string {
  if (daysOnTarget >= 5) return 'Strong rhythm. Keep it rolling.';
  if (daysOnTarget >= 3) return "You're building consistency.";
  return 'Every meal logged is a step forward.';
}

export type BuildFuelRhythmInput = {
  /** All known logs for the window (history + today's live logs). Duplicates by id are ignored. */
  logs: RhythmLog[];
  now?: Date;
  target?: number;
  /** ISO timestamp of account creation; days before that local date are not counted as misses. */
  accountCreatedAt?: string | null;
  totalDays?: number;
};

export function buildFuelRhythm({
  logs,
  now = new Date(),
  target = DAILY_MEAL_TARGET,
  accountCreatedAt,
  totalDays = FUEL_RHYTHM_DAYS,
}: BuildFuelRhythmInput): FuelRhythmSummary {
  const starts = getRhythmDayStarts(now, totalDays);
  const keys = starts.map(localDateKey);
  const todayKey = keys[keys.length - 1];

  // De-duplicate by id, then bucket by the log's own LOCAL date.
  const byId = new Map<string, RhythmLog>();
  for (const log of logs) {
    if (log?.id && !byId.has(log.id)) byId.set(log.id, log);
  }
  const buckets = new Map<string, RhythmLog[]>(keys.map((k) => [k, []]));
  for (const log of byId.values()) {
    const t = new Date(log.created_at);
    if (Number.isNaN(t.getTime())) continue;
    const bucket = buckets.get(localDateKey(t));
    if (bucket) bucket.push(log);
  }

  let createdKey: string | null = null;
  if (accountCreatedAt) {
    const created = new Date(accountCreatedAt);
    if (!Number.isNaN(created.getTime())) createdKey = localDateKey(created);
  }

  let daysOnTarget = 0;
  let hasPreAccountDays = false;

  const days: RhythmDay[] = starts.map((start, i) => {
    const dateKey = keys[i];
    const { meals, snacks } = countMealsAndSnacks(buckets.get(dateKey) ?? []);
    const mealEquivalent = computeMealEquivalentTotal(meals, snacks);
    const beforeAccount = createdKey != null && dateKey < createdKey;

    let status: RhythmDayStatus;
    if (beforeAccount) {
      status = 'before_account';
      hasPreAccountDays = true;
    } else if (mealEquivalent >= target) {
      status = 'complete';
      daysOnTarget += 1;
    } else if (mealEquivalent > 0) {
      status = 'partial';
    } else {
      status = 'empty';
    }

    return {
      dateKey,
      weekdayShort: WEEKDAY_SHORT[start.getDay()],
      weekdayLong: WEEKDAY_LONG[start.getDay()],
      isToday: dateKey === todayKey,
      meals,
      snacks,
      mealEquivalent,
      progressLabel: `${formatMealEquivalentForGauge(meals, snacks)}/${target}`,
      status,
    };
  });

  return {
    days,
    daysOnTarget,
    totalDays,
    target,
    hasPreAccountDays,
    feedback: rhythmFeedback(daysOnTarget),
  };
}
