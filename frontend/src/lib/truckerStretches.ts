import { supabase } from './supabase';
import {
  STRETCH_ROUTINES,
  TRUCKER_STRETCH_TARGET_AREA,
  TRUCKER_STRETCH_WORKOUT_STYLE,
  estimateRoutineMinutes,
  type StretchRoutine,
  type StretchRoutineItem,
} from '../data/truckerStretchRoutines';

export type ResolvedStretchItem = StretchRoutineItem & {
  /** Real `exercises.id` from Supabase. */
  exerciseId: string;
  row: Record<string, unknown>;
};

export type ResolvedStretchRoutine = {
  routine: StretchRoutine;
  items: ResolvedStretchItem[];
  /** Library names that had no active `exercises` row (reported, never substituted). */
  missing: string[];
  minutes: number;
};

/** A routine needs at least this many resolved exercises to be startable. */
export const MIN_RESOLVED_EXERCISES = 3;

export function isRoutineStartable(r: ResolvedStretchRoutine): boolean {
  return r.items.length >= MIN_RESOLVED_EXERCISES;
}

/**
 * Resolve every routine's exercises with ONE query (no duplicate fetches, no duplicate records).
 * Missing exercises are dropped and reported, never replaced with unrelated movements.
 */
export async function resolveStretchRoutines(): Promise<ResolvedStretchRoutine[]> {
  const names = [...new Set(STRETCH_ROUTINES.flatMap((r) => r.items.map((i) => i.name)))];
  const { data, error } = await supabase
    .from('exercises')
    .select('*')
    .in('name', names)
    .eq('is_active', true);

  if (error) {
    console.warn('[truckerStretches] exercise lookup failed:', error.message);
  }

  const byName = new Map<string, Record<string, unknown>>();
  for (const row of (data ?? []) as Record<string, unknown>[]) {
    const key = String(row.name ?? '');
    if (key && !byName.has(key)) byName.set(key, row);
  }

  return STRETCH_ROUTINES.map((routine) => {
    const items: ResolvedStretchItem[] = [];
    const missing: string[] = [];
    for (const item of routine.items) {
      const row = byName.get(item.name);
      if (row && row.id) {
        items.push({ ...item, exerciseId: String(row.id), row });
      } else {
        missing.push(item.name);
      }
    }
    if (missing.length > 0 && __DEV__) {
      console.warn(`[truckerStretches] ${routine.title}: missing exercises`, missing);
    }
    return { routine, items, missing, minutes: estimateRoutineMinutes(items) };
  });
}

/**
 * Create the generated_workouts + generated_workout_exercises rows for a routine so it runs through
 * the existing workout-ready -> workout-in-progress -> complete-workout-session pipeline.
 * Miles use the app's existing rule (iron_miles_reward = duration_minutes); no new reward values.
 */
export async function createStretchRoutineWorkout(
  userId: string,
  resolved: ResolvedStretchRoutine,
): Promise<{ generatedWorkoutId: string } | { error: string }> {
  if (!userId) return { error: 'Sign in to start a routine.' };
  if (!isRoutineStartable(resolved)) {
    return { error: 'This routine is not available right now.' };
  }

  const { data: gwRows, error: gwErr } = await supabase
    .from('generated_workouts')
    .insert({
      user_id: userId,
      title: resolved.routine.title,
      target_area: TRUCKER_STRETCH_TARGET_AREA,
      equipment_selected: ['bodyweight'],
      duration_minutes: resolved.minutes,
      workout_style: TRUCKER_STRETCH_WORKOUT_STYLE,
      iron_miles_reward: resolved.minutes,
      status: 'generated',
    })
    .select('id')
    .limit(1);

  if (gwErr || !gwRows?.length) {
    console.warn('[truckerStretches] generated_workouts insert:', gwErr?.message);
    return { error: gwErr?.message ?? 'Could not create routine.' };
  }

  const generatedWorkoutId = String(gwRows[0].id);
  const lines = resolved.items.map((item, index) => ({
    generated_workout_id: generatedWorkoutId,
    exercise_id: item.exerciseId,
    exercise_order: index + 1,
    sets_assigned: item.sets,
    reps_assigned: item.reps,
    instruction_override: null,
  }));

  const { error: insErr } = await supabase.from('generated_workout_exercises').insert(lines);
  if (insErr) {
    console.warn('[truckerStretches] generated_workout_exercises insert:', insErr.message);
    await supabase.from('generated_workouts').delete().eq('id', generatedWorkoutId);
    return { error: insErr.message ?? 'Could not attach exercises.' };
  }

  return { generatedWorkoutId };
}
