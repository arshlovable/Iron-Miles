/**
 * Trucker Stretches: curated routines built ONLY from exercises that already exist in the
 * Iron Miles v1 library (see exerciseLibraryV1.ts). Exercises are referenced by display name and
 * resolved to real `exercises` rows at runtime; no IDs, videos, or records are invented here.
 *
 * This file intentionally has no imports so it can be unit-checked in plain Node.
 */

export const TRUCKER_STRETCH_TARGET_AREA = 'trucker_stretches';
export const TRUCKER_STRETCH_WORKOUT_STYLE = 'mobility';

/** Safety copy shown wherever routines are presented. */
export const TRUCKER_STRETCH_SAFETY_NOTICE =
  'For safely parked breaks only. Never stretch while driving or with the engine in gear.';

export type StretchRoutineItem = {
  /** Exact v1 library display name (matches `exercises.name`). */
  name: string;
  /** Rounds. For "per side" items, one round covers both sides. */
  sets: number;
  /** Prescription string stored as `reps_assigned` (e.g. "30 sec per side", "10 each way"). */
  reps: string;
  /** True when the movement needs floor space / a mat. */
  needsFloor?: boolean;
};

export type StretchRoutine = {
  id: 'after-long-drive' | 'fuel-stop-reset' | 'before-bed';
  title: string;
  description: string;
  /** Duration target in minutes (inclusive), shown to maintainers; UI shows the computed estimate. */
  targetMinutes: { min: number; max: number };
  icon: string;
  items: StretchRoutineItem[];
};

export const STRETCH_ROUTINES: StretchRoutine[] = [
  {
    id: 'after-long-drive',
    title: 'After a Long Drive',
    description: 'Gentle mobility for hips, hamstrings, chest, and upper back after hours of sitting.',
    targetMinutes: { min: 8, max: 10 },
    icon: 'truck-fast-outline',
    items: [
      { name: 'Shoulder Circles', sets: 1, reps: '10 each way' },
      { name: 'Doorway Chest Stretch', sets: 1, reps: '30 sec per side' },
      { name: 'Hip Flexor Stretch', sets: 2, reps: '30 sec per side' },
      { name: 'Pigeon Stretch', sets: 1, reps: '30 sec per side', needsFloor: true },
      { name: 'Seated Forward Fold', sets: 2, reps: '40 sec', needsFloor: true },
      { name: 'Thoracic Rotation', sets: 1, reps: '10 per side', needsFloor: true },
    ],
  },
  {
    id: 'fuel-stop-reset',
    title: 'Fuel Stop Reset',
    description: 'Quick standing moves for a fuel or rest stop. No mat or setup.',
    targetMinutes: { min: 5, max: 5 },
    icon: 'gas-station-outline',
    items: [
      { name: 'Shoulder Circles', sets: 1, reps: '10 each way' },
      { name: 'Doorway Chest Stretch', sets: 1, reps: '30 sec per side' },
      { name: 'Hip Flexor Stretch', sets: 1, reps: '30 sec per side' },
      { name: 'Calf Raises', sets: 1, reps: '20 reps' },
    ],
  },
  {
    id: 'before-bed',
    title: 'Before Bed',
    description: 'Slow, easy stretching to wind down after the workday.',
    targetMinutes: { min: 5, max: 8 },
    icon: 'weather-night',
    items: [
      { name: 'Thoracic Rotation', sets: 1, reps: '10 per side', needsFloor: true },
      { name: 'Pigeon Stretch', sets: 1, reps: '30 sec per side', needsFloor: true },
      { name: 'Hip Flexor Stretch', sets: 1, reps: '30 sec per side' },
      { name: 'Seated Forward Fold', sets: 2, reps: '40 sec', needsFloor: true },
      { name: 'Cobra Stretch', sets: 1, reps: '25 sec', needsFloor: true },
    ],
  },
];

// ─── Duration model (shared by UI and the saved `duration_minutes`) ────────────────────────────

/** Approximate seconds per controlled rep when an item is rep-based. */
export const SECONDS_PER_REP = 3;
/** Positioning time before the first round of each exercise. */
export const EXERCISE_SETUP_SECONDS = 10;
/** Short pause between rounds of the same exercise. */
export const BETWEEN_ROUNDS_SECONDS = 5;

export type ParsedPrescription = {
  kind: 'hold' | 'reps';
  /** Hold seconds (kind=hold) or reps (kind=reps) for ONE side/direction. */
  amount: number;
  /** 2 for "per side" / "each way", otherwise 1. */
  sides: number;
};

export function parsePrescription(raw: string): ParsedPrescription {
  const text = String(raw ?? '').toLowerCase();
  const n = parseInt(text.match(/\d+/)?.[0] ?? '', 10);
  const amount = Number.isFinite(n) && n > 0 ? n : 30;
  const sides = /per side|each side|each way|each leg|per leg/.test(text) ? 2 : 1;
  const isHold = /sec|hold|min/.test(text);
  return { kind: isHold ? 'hold' : 'reps', amount, sides };
}

export function estimateItemSeconds(item: Pick<StretchRoutineItem, 'sets' | 'reps'>): number {
  const p = parsePrescription(item.reps);
  const work = (p.kind === 'hold' ? p.amount : p.amount * SECONDS_PER_REP) * p.sides;
  const sets = Math.max(1, Math.round(item.sets));
  return sets * work + (sets - 1) * BETWEEN_ROUNDS_SECONDS + EXERCISE_SETUP_SECONDS;
}

export function estimateRoutineSeconds(items: Pick<StretchRoutineItem, 'sets' | 'reps'>[]): number {
  return items.reduce((sum, it) => sum + estimateItemSeconds(it), 0);
}

/** Whole minutes for display and `generated_workouts.duration_minutes` (never below 1). */
export function estimateRoutineMinutes(items: Pick<StretchRoutineItem, 'sets' | 'reps'>[]): number {
  return Math.max(1, Math.round(estimateRoutineSeconds(items) / 60));
}

/** Human-readable prescription, e.g. "2 × 30 sec per side". */
export function formatPrescription(item: Pick<StretchRoutineItem, 'sets' | 'reps'>): string {
  return item.sets > 1 ? `${item.sets} × ${item.reps}` : item.reps;
}
