-- Google Play account-deletion compliance: ensure deleting the Auth user
-- cascades through every Iron Miles user-owned table so no orphaned or
-- leftover personal data remains.
--
-- Note: two pre-existing `profiles` rows have no matching `auth.users` row
-- (legacy/test data predating this constraint). The new profiles->auth.users
-- FK is added as NOT VALID so this migration does not fail on that existing
-- data; it still enforces cascade delete going forward and for all rows that
-- do have a matching auth user (i.e. every real account).

-- 1. profiles.id -> auth.users.id, cascade delete.
alter table public.profiles
  add constraint profiles_id_fkey
  foreign key (id) references auth.users (id) on delete cascade
  not valid;

-- 2. generated_workouts.user_id: SET NULL -> CASCADE (was leaving orphaned rows).
alter table public.generated_workouts
  drop constraint if exists generated_workouts_user_id_fkey;
alter table public.generated_workouts
  add constraint generated_workouts_user_id_fkey
  foreign key (user_id) references public.profiles (id) on delete cascade;

-- 3. workout_sessions.user_id: SET NULL -> CASCADE.
alter table public.workout_sessions
  drop constraint if exists workout_sessions_user_id_fkey;
alter table public.workout_sessions
  add constraint workout_sessions_user_id_fkey
  foreign key (user_id) references public.profiles (id) on delete cascade;

-- 4. iron_miles_log.user_id: SET NULL -> CASCADE.
alter table public.iron_miles_log
  drop constraint if exists iron_miles_log_user_id_fkey;
alter table public.iron_miles_log
  add constraint iron_miles_log_user_id_fkey
  foreign key (user_id) references public.profiles (id) on delete cascade;

-- fuel_logs (references auth.users directly) and saved_workouts /
-- saved_workout_exercises (reference profiles / saved_workouts) already
-- cascade correctly and are not changed here.
