import { Alert } from 'react-native';
import type { Router } from 'expo-router';
import { getTodayLocalDayBounds } from './fuel-logs';
import { hasIronMilesProAccess } from './proAccess';
import { presentIronMilesProPaywallIfNeeded } from './revenueCat';
import { supabase } from './supabase';

/** Free tier: lifetime workout generates before Pro is required. */
export const FREE_WORKOUT_GENERATE_LIMIT = 3;

/** Free tier: fuel log inserts allowed per local calendar day. */
export const FREE_FUEL_LOGS_PER_DAY = 5;

export type GateResult = {
  allowed: boolean;
  reason?: 'pro' | 'free_ok' | 'limit' | 'unsigned' | 'error';
  used?: number;
  limit?: number;
};

async function countGeneratedWorkouts(userId: string): Promise<number> {
  // Trucker Stretches routines reuse generated_workouts rows to track sessions; they are not
  // "workout generations" and must not consume the free-tier generation limit.
  const { count, error } = await supabase
    .from('generated_workouts')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .or('target_area.is.null,target_area.neq.trucker_stretches');

  if (error) {
    if (__DEV__) {
      console.warn('[premiumGates] generated_workouts count failed:', error);
    }
    return Number.POSITIVE_INFINITY; // fail closed for free users if we cannot count
  }
  return count ?? 0;
}

async function countTodayFuelLogs(userId: string): Promise<number> {
  const { start, end } = getTodayLocalDayBounds();
  const { count, error } = await supabase
    .from('fuel_logs')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .gte('created_at', start.toISOString())
    .lte('created_at', end.toISOString());

  if (error) {
    if (__DEV__) {
      console.warn('[premiumGates] fuel_logs count failed:', error);
    }
    return Number.POSITIVE_INFINITY;
  }
  return count ?? 0;
}

function showLimitAlert(title: string, message: string) {
  Alert.alert(title, message, [{ text: 'OK' }]);
}

/**
 * Returns whether the user may generate another workout.
 */
export async function checkWorkoutGenerateAccess(userId: string | null | undefined): Promise<GateResult> {
  if (!userId) return { allowed: false, reason: 'unsigned' };

  if (await hasIronMilesProAccess(userId)) {
    return { allowed: true, reason: 'pro' };
  }

  const used = await countGeneratedWorkouts(userId);
  if (!Number.isFinite(used)) {
    return { allowed: false, reason: 'error' };
  }
  if (used >= FREE_WORKOUT_GENERATE_LIMIT) {
    return {
      allowed: false,
      reason: 'limit',
      used,
      limit: FREE_WORKOUT_GENERATE_LIMIT,
    };
  }
  return {
    allowed: true,
    reason: 'free_ok',
    used,
    limit: FREE_WORKOUT_GENERATE_LIMIT,
  };
}

/**
 * Returns whether the user may add another fuel log today.
 */
export async function checkFuelLogAccess(userId: string | null | undefined): Promise<GateResult> {
  if (!userId) return { allowed: false, reason: 'unsigned' };

  if (await hasIronMilesProAccess(userId)) {
    return { allowed: true, reason: 'pro' };
  }

  const used = await countTodayFuelLogs(userId);
  if (!Number.isFinite(used)) {
    return { allowed: false, reason: 'error' };
  }
  if (used >= FREE_FUEL_LOGS_PER_DAY) {
    return {
      allowed: false,
      reason: 'limit',
      used,
      limit: FREE_FUEL_LOGS_PER_DAY,
    };
  }
  return {
    allowed: true,
    reason: 'free_ok',
    used,
    limit: FREE_FUEL_LOGS_PER_DAY,
  };
}

/**
 * If over the free generate limit, present Pro paywall; allow only if they subscribe (or already Pro).
 */
export async function ensureWorkoutGenerateAllowed(
  userId: string | null | undefined,
): Promise<boolean> {
  const gate = await checkWorkoutGenerateAccess(userId);
  if (gate.allowed) return true;
  if (gate.reason === 'unsigned') {
    showLimitAlert('Sign in required', 'Sign in to generate a workout.');
    return false;
  }

  await presentIronMilesProPaywallIfNeeded(userId);
  if (await hasIronMilesProAccess(userId)) return true;

  showLimitAlert(
    'Iron Miles Pro',
    `Free plan includes ${FREE_WORKOUT_GENERATE_LIMIT} workout generations. Upgrade to Pro for unlimited routes.`,
  );
  return false;
}

/**
 * If over the free daily fuel limit, present Pro paywall; allow only if they subscribe.
 */
export async function ensureFuelLogAllowed(userId: string | null | undefined): Promise<boolean> {
  const gate = await checkFuelLogAccess(userId);
  if (gate.allowed) return true;
  if (gate.reason === 'unsigned') {
    showLimitAlert('Sign in required', 'Sign in to log fuel.');
    return false;
  }

  await presentIronMilesProPaywallIfNeeded(userId);
  if (await hasIronMilesProAccess(userId)) return true;

  showLimitAlert(
    'Iron Miles Pro',
    `Free plan includes ${FREE_FUEL_LOGS_PER_DAY} fuel entries per day. Upgrade to Pro for unlimited logging.`,
  );
  return false;
}

/** Navigate to generate-workout only when the free/Pro gate allows. */
export async function navigateToGenerateWorkoutIfAllowed(
  router: Pick<Router, 'push'>,
  userId: string | null | undefined,
): Promise<boolean> {
  const ok = await ensureWorkoutGenerateAllowed(userId);
  if (!ok) return false;
  router.push('/generate-workout');
  return true;
}
