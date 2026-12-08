import type { WorkoutExerciseItem } from '../components/WorkoutInProgress';
import { computeSmartRestDuration, lookupExerciseLibraryMeta } from './smartRestDuration';

export function enrichExerciseWithSmartRest(
  exercise: WorkoutExerciseItem,
  workoutStyle?: string | null,
  difficultyLevel?: string | null,
): WorkoutExerciseItem {
  const lib = lookupExerciseLibraryMeta(exercise.name, exercise.exercise_id);
  const movement_pattern = exercise.movement_pattern ?? lib?.movement_pattern;
  const category = exercise.category ?? lib?.category;
  const difficulty_level = exercise.difficulty_level ?? lib?.difficulty_level;

  const smart = computeSmartRestDuration({
    workoutStyle,
    difficultyLevel,
    movement_pattern,
    category,
    exercise_difficulty: difficulty_level,
    exercise_id: exercise.exercise_id,
  });

  return {
    ...exercise,
    movement_pattern,
    category,
    difficulty_level,
    rest: smart.seconds,
    rest_reason: smart.reasonLabel,
  };
}