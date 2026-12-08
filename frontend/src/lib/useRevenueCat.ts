import { useEffect } from 'react';
import {
  configureRevenueCat,
  identifyRevenueCatUser,
  isRevenueCatEnabled,
  resetRevenueCatUser,
} from './revenueCat';
import { useAuth } from '../context/AuthContext';

/**
 * Initializes RevenueCat on Android and iOS (when enabled) and syncs the Supabase user id.
 *
 * Intentionally does NOT present a paywall on cold start, sign-in, or app
 * foreground/resume. That automatic app-open paywall was the source of two
 * bugs: (1) brand-new signups instantly saw a paywall because of a
 * device-global "first workout done" flag left by a previous account on the
 * same device, and (2) dismissing the paywall could immediately re-trigger it
 * via the native RevenueCat modal's AppState bounce on close, trapping free
 * users. The paywall now only appears from `presentPaywallAfterWorkoutComplete`
 * (Route Complete) and explicit Pro-feature gates (Generate / Fuel limits) —
 * see `revenueCat.ts`.
 */
export function useRevenueCat(): void {
  const { user, loading } = useAuth();

  useEffect(() => {
    if (!isRevenueCatEnabled() || loading) return;

    let cancelled = false;

    (async () => {
      await configureRevenueCat();
      if (cancelled) return;
      if (user?.id) {
        await identifyRevenueCatUser(user.id);
      } else {
        await resetRevenueCatUser();
      }
    })().catch((error) => {
      if (__DEV__) {
        console.warn('[RevenueCat] useRevenueCat sync failed:', error);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [loading, user?.id]);
}
