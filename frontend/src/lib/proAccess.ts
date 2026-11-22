import { Platform } from 'react-native';
import { supabase } from './supabase';
import { hasIronMilesProFromRevenueCat, isRevenueCatEnabled } from './revenueCat';

let cachedOverride: { userId: string; value: boolean } | null = null;

/** Sync override from AuthContext profile load to avoid extra reads during gating. */
export function syncProOverrideCache(
  userId: string | null | undefined,
  proOverride: boolean | null | undefined,
): void {
  if (!userId) {
    cachedOverride = null;
    return;
  }
  cachedOverride = { userId, value: proOverride === true };
}

export function clearProOverrideCache(): void {
  cachedOverride = null;
}

async function fetchProOverride(userId: string): Promise<boolean> {
  if (cachedOverride?.userId === userId) {
    return cachedOverride.value;
  }

  const { data, error } = await supabase
    .from('profiles')
    .select('pro_override')
    .eq('id', userId)
    .maybeSingle();

  if (error) {
    if (__DEV__) {
      console.warn('[proAccess] pro_override fetch failed:', error);
    }
    return false;
  }

  const value = data?.pro_override === true;
  cachedOverride = { userId, value };
  return value;
}

/**
 * True when the user has Pro via RevenueCat entitlement or a server-controlled override.
 * Android preview builds (RevenueCat flag off) remain ungated.
 * iOS never auto-grants Pro when billing is unconfigured.
 */
export async function hasIronMilesProAccess(userId?: string | null): Promise<boolean> {
  if (!isRevenueCatEnabled()) return Platform.OS === 'android';

  if (userId && (await fetchProOverride(userId))) {
    return true;
  }

  return hasIronMilesProFromRevenueCat();
}
