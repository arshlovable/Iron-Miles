/**
 * Local exercise video lookup.
 *
 * Demo MP4s are no longer bundled. Playback uses public.exercises.video_url
 * (Supabase Storage). Files remain on disk under assets/exercise-videos/ as
 * a backup and are excluded from EAS uploads.
 *
 * These helpers stay so ExerciseDetail can still accept a local asset later.
 */

/**
 * Returns the local bundled video asset for the given exercise slug.
 * Always null after unbundle (remote URL or placeholder).
 */
export function getLocalVideoBySlug(_slug: string): number | null {
  return null;
}

/**
 * Returns the local bundled video asset for the given exercise display name.
 * Always null after unbundle (remote URL or placeholder).
 */
export function getLocalVideoByName(_name: string): number | null {
  return null;
}
