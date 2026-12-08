import { EXERCISE_LIBRARY_V1 } from '../data/exerciseLibraryV1';

/** Training goal for rest prescription (maps from app workout style + load). */
export type RestTrainingGoal =
  | 'hypertrophy'
  | 'strength'
  | 'endurance'
  | 'general_fitness'
  | 'mobility_recovery';

export type ExerciseLoadClass = 'compound' | 'isolation';

export type WorkoutIntensity = 'low' | 'moderate' | 'high' | 'very_high';

export type SmartRestInput = {
  workoutStyle?: string | null;
  difficultyLevel?: string | null;
  movement_pattern?: string | null;
  exercise_id?: string | null;
  exercise_slug?: string | null;
  category?: string | null;
  exercise_difficulty?: string | null;
};

export type SmartRestResult = {
  seconds: number;
  reasonLabel: string;
};

const BASE_REST_SEC: Record<RestTrainingGoal, Record<ExerciseLoadClass, number>> = {
  hypertrophy: { compound: 120, isolation: 75 },
  strength: { compound: 180, isolation: 105 },
  endurance: { compound: 60, isolation: 40 },
  general_fitness: { compound: 75, isolation: 60 },
  mobility_recovery: { compound: 30, isolation: 20 },
};

const COMPOUND_PATTERNS = new Set([
  'squat',
  'hinge',
  'lunge',
  'press',
  'pull',
  'push',
  'bridge',
]);

const ISOLATION_PATTERNS = new Set([
  'calf_raise',
  'hip_flexion',
  'thoracic_mobility',
  'hip_mobility',
  'spine_decompression',
  'anti_rotation',
  'core_stability',
]);

const libraryById = new Map<string, (typeof EXERCISE_LIBRARY_V1)[number]>();
const libraryBySlug = new Map<string, (typeof EXERCISE_LIBRARY_V1)[number]>();
const libraryByName = new Map<string, (typeof EXERCISE_LIBRARY_V1)[number]>();
for (const ex of EXERCISE_LIBRARY_V1) {
  libraryBySlug.set(ex.slug, ex);
  libraryByName.set(ex.name.toLowerCase().trim(), ex);
}

export function lookupExerciseLibraryMeta(name?: string | null, exerciseId?: string | null) {
  if (exerciseId && libraryById.has(exerciseId)) return libraryById.get(exerciseId)!;
  const key = (name ?? '').toLowerCase().trim();
  if (key) return libraryByName.get(key) ?? null;
  return null;
}

export function mapWorkoutStyleToRestGoal(
  workoutStyle?: string | null,
  difficultyLevel?: string | null,
): RestTrainingGoal {
  const style = (workoutStyle ?? 'strength').toLowerCase().trim();
  const diff = (difficultyLevel ?? 'medium').toLowerCase().trim();

  if (style === 'mobility' || style === 'recovery') return 'mobility_recovery';
  if (style === 'burn' || style === 'burn_calories' || style === 'cardio') return 'endurance';
  if (style === 'strength' || style === 'hypertrophy') {
    if (diff === 'hard') return 'strength';
    if (diff === 'easy') return 'general_fitness';
    return 'hypertrophy';
  }
  return 'hypertrophy';
}

export function mapDifficultyToIntensity(
  difficultyLevel?: string | null,
  exerciseDifficulty?: string | null,
): WorkoutIntensity {
  const wd = (difficultyLevel ?? 'medium').toLowerCase().trim();
  const ed = (exerciseDifficulty ?? '').toLowerCase().trim();

  if (wd === 'easy') return 'low';
  if (wd === 'medium') return 'moderate';
  if (wd === 'hard' && ed === 'hard') return 'very_high';
  if (wd === 'hard') return 'high';
  return 'moderate';
}

export function classifyExerciseLoad(input: SmartRestInput): ExerciseLoadClass {
  const fromLib = resolveLibraryExercise(input);
  const pattern = (input.movement_pattern ?? fromLib?.movement_pattern ?? '')
    .toLowerCase()
    .trim();
  const category = (input.category ?? fromLib?.category ?? '').toLowerCase().trim();

  if (pattern && ISOLATION_PATTERNS.has(pattern)) return 'isolation';
  if (pattern && COMPOUND_PATTERNS.has(pattern)) return 'compound';
  if (category === 'mobility') return 'isolation';

  // Safe default when metadata is missing.
  if (pattern) return 'compound';
  return 'compound';
}

function resolveLibraryExercise(input: SmartRestInput) {
  if (input.exercise_slug) {
    return libraryBySlug.get(input.exercise_slug) ?? null;
  }
  if (input.exercise_id && libraryById.has(input.exercise_id)) {
    return libraryById.get(input.exercise_id)!;
  }
  return null;
}

function intensityBonusSeconds(intensity: WorkoutIntensity, load: ExerciseLoadClass): number {
  if (load !== 'compound') return 0;
  if (intensity === 'high') return 30;
  if (intensity === 'very_high') return 60;
  return 0;
}

function formatReason(
  goal: RestTrainingGoal,
  load: ExerciseLoadClass,
  intensity: WorkoutIntensity,
  totalSec: number,
): string {
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  const time = mins > 0 ? `${mins}:${secs.toString().padStart(2, '0')}` : `${secs}s`;

  if (goal === 'mobility_recovery') return `Reset — ${time} recovery`;
  if (goal === 'endurance') return `Quick reset — ${time}`;
  if (intensity === 'very_high' && load === 'compound') return `Heavy set — ${time} recovery`;
  if (intensity === 'high' && load === 'compound') return `Hard set — ${time} recovery`;
  if (load === 'compound') return `Compound work — ${time} recovery`;
  return `Recovery — ${time}`;
}

export function computeSmartRestDuration(input: SmartRestInput): SmartRestResult {
  const fromLib = resolveLibraryExercise(input);
  const goal = mapWorkoutStyleToRestGoal(input.workoutStyle, input.difficultyLevel);
  const load = classifyExerciseLoad({
    ...input,
    movement_pattern: input.movement_pattern ?? fromLib?.movement_pattern,
    category: input.category ?? fromLib?.category,
    exercise_difficulty: input.exercise_difficulty ?? fromLib?.difficulty_level,
  });
  const intensity = mapDifficultyToIntensity(
    input.difficultyLevel,
    input.exercise_difficulty ?? fromLib?.difficulty_level,
  );

  const base = BASE_REST_SEC[goal][load];
  const total = base + intensityBonusSeconds(intensity, load);

  return {
    seconds: total,
    reasonLabel: formatReason(goal, load, intensity, total),
  };
}

/** Backward-compatible snapshot rest when per-exercise metadata is unavailable (e.g. saved totals). */
export function computeRestSecondsForSnapshot(
  workoutStyle: string | null | undefined,
  difficulty: string,
  sample?: Omit<SmartRestInput, 'workoutStyle' | 'difficultyLevel'>,
): number {
  return computeSmartRestDuration({
    workoutStyle,
    difficultyLevel: difficulty,
    ...sample,
  }).seconds;
}

export function formatRestClock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, '0')}`;
}