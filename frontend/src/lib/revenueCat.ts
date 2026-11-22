import { Platform } from 'react-native';

/** RevenueCat entitlement identifier — create as "Iron Miles Pro" in the dashboard with this id. */
export const IRON_MILES_PRO_ENTITLEMENT = 'iron_miles_pro';

type PurchasesModule = typeof import('react-native-purchases').default;
type RevenueCatUIModule = typeof import('react-native-purchases-ui').default;

/**
 * Paywall triggers.
 *
 * - `workout_complete`: shown after a finished workout (Route Complete). Automatic —
 *   can be session-suppressed after the user dismisses it without purchasing, so they
 *   are not immediately re-shown the same paywall.
 * - `explicit`: a Pro-feature gate the user actively hit (Generate / Fuel limits).
 *   Never session-suppressed — a free user who keeps using Pro-gated features should
 *   keep seeing the paywall each time they hit the limit.
 *
 * IMPORTANT: There is intentionally no automatic paywall on sign-in, cold start, or
 * app foreground/resume. That was the source of two bugs:
 *   1. New signups instantly saw a paywall (a device-global "first workout done"
 *      flag from a previous account on the same device gated it).
 *   2. Dismissing the paywall (X) could immediately re-trigger it via the native
 *      RevenueCat modal's AppState inactive→active bounce on close.
 * Do not reintroduce an automatic app-open paywall without solving both of those.
 */
export type PaywallTrigger = 'workout_complete' | 'explicit';

function isAutomaticTrigger(trigger: PaywallTrigger): boolean {
  return trigger !== 'explicit';
}

let configured = false;
let purchases: PurchasesModule | null = null;
let revenueCatUI: RevenueCatUIModule | null = null;
let paywallPresenting = false;

/**
 * After an automatic (workout_complete) paywall is dismissed without purchase, skip
 * further automatic presentations for the rest of this JS session so the user can
 * keep using the free app. Cleared on sign-out / process restart. Never blocks
 * explicit Pro-feature gates (Generate / Fuel).
 *
 * Set on BOTH the success path (user tapped X) and the error/catch path, because
 * Android can throw from `presentPaywallIfNeeded` on user-cancel instead of resolving
 * cleanly — treating only the success path as "dismissed" was the earlier bug that
 * let the paywall keep re-arming.
 */
let automaticPaywallDismissedThisSession = false;

function isNativeStorePlatform(): boolean {
  return Platform.OS === 'ios' || Platform.OS === 'android';
}

/**
 * Billing is on for production native builds (EXPO_PUBLIC_REVENUECAT_ENABLED=true).
 * Preview APKs leave this off so Play/RevenueCat errors cannot interrupt testing.
 * Web never initializes native RevenueCat.
 */
export function isRevenueCatEnabled(): boolean {
  if (!isNativeStorePlatform()) return false;
  const flag = process.env.EXPO_PUBLIC_REVENUECAT_ENABLED?.trim().toLowerCase();
  return flag === '1' || flag === 'true';
}

function getRevenueCatApiKey(): string | null {
  if (Platform.OS === 'android') {
    return process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY?.trim() || null;
  }
  if (Platform.OS === 'ios') {
    return process.env.EXPO_PUBLIC_REVENUECAT_IOS_API_KEY?.trim() || null;
  }
  return null;
}

function missingApiKeyWarning(): string {
  if (Platform.OS === 'ios') {
    return '[RevenueCat] EXPO_PUBLIC_REVENUECAT_IOS_API_KEY is not set; purchases disabled.';
  }
  return '[RevenueCat] EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY is not set; purchases disabled.';
}

async function loadPurchases(): Promise<PurchasesModule | null> {
  if (!isNativeStorePlatform()) return null;
  if (purchases) return purchases;
  try {
    const mod = await import('react-native-purchases');
    purchases = mod.default;
    return purchases;
  } catch (error) {
    if (__DEV__) {
      console.warn('[RevenueCat] react-native-purchases unavailable:', error);
    }
    return null;
  }
}

async function loadRevenueCatUI(): Promise<RevenueCatUIModule | null> {
  if (!isNativeStorePlatform()) return null;
  if (revenueCatUI) return revenueCatUI;
  try {
    const mod = await import('react-native-purchases-ui');
    revenueCatUI = mod.default;
    return revenueCatUI;
  } catch (error) {
    if (__DEV__) {
      console.warn('[RevenueCat] react-native-purchases-ui unavailable:', error);
    }
    return null;
  }
}

/**
 * Configure RevenueCat once on Android/iOS. Safe no-op on web or when the API key is missing.
 */
export async function configureRevenueCat(): Promise<void> {
  if (configured || !isRevenueCatEnabled()) return;

  const apiKey = getRevenueCatApiKey();
  if (!apiKey) {
    if (__DEV__) {
      console.warn(missingApiKeyWarning());
    }
    return;
  }

  // Release/preview binaries are store-signed. RevenueCat force-closes the
  // process if a Test Store key (test_...) is configured on those builds.
  if (!__DEV__ && apiKey.startsWith('test_')) {
    console.warn(
      Platform.OS === 'ios'
        ? '[RevenueCat] Ignoring test_ API key on a release build. Use the Apple public SDK key (appl_...).'
        : '[RevenueCat] Ignoring test_ API key on a release build. Use the Google Play public SDK key (goog_...).',
    );
    return;
  }

  const Purchases = await loadPurchases();
  if (!Purchases) return;

  try {
    if (__DEV__) {
      const { LOG_LEVEL } = await import('react-native-purchases');
      Purchases.setLogLevel(LOG_LEVEL.VERBOSE);
    }
    await Purchases.configure({ apiKey });
    configured = true;
    if (__DEV__) {
      console.log(`[RevenueCat] configured for ${Platform.OS}`);
    }
  } catch (error) {
    if (__DEV__) {
      console.warn('[RevenueCat] configure failed:', error);
    }
  }
}

export async function identifyRevenueCatUser(appUserId: string): Promise<void> {
  if (!isRevenueCatEnabled() || !appUserId) return;
  await configureRevenueCat();
  const Purchases = await loadPurchases();
  if (!Purchases || !configured) return;

  try {
    await Purchases.logIn(appUserId);
  } catch (error) {
    if (__DEV__) {
      console.warn('[RevenueCat] logIn failed:', error);
    }
  }
}

export async function resetRevenueCatUser(): Promise<void> {
  if (!isRevenueCatEnabled()) return;
  // Fresh user / signed-out session — clear automatic-dismiss suppression so the
  // next signed-in user (even on the same device) starts with a clean slate.
  automaticPaywallDismissedThisSession = false;

  const Purchases = await loadPurchases();
  if (!Purchases || !configured) return;

  try {
    await Purchases.logOut();
  } catch (error) {
    if (__DEV__) {
      console.warn('[RevenueCat] logOut failed:', error);
    }
  }
}

/** RevenueCat entitlement only — use hasIronMilesProAccess() for full Pro checks. */
export async function hasIronMilesProFromRevenueCat(): Promise<boolean> {
  // Android preview (flag off): remain ungated. iOS/web never auto-grant Pro.
  if (!isRevenueCatEnabled()) return Platform.OS === 'android';
  await configureRevenueCat();
  const Purchases = await loadPurchases();
  if (!Purchases || !configured) return false;

  try {
    const info = await Purchases.getCustomerInfo();
    return typeof info.entitlements.active[IRON_MILES_PRO_ENTITLEMENT] !== 'undefined';
  } catch (error) {
    if (__DEV__) {
      console.warn('[RevenueCat] getCustomerInfo failed:', error);
    }
    return false;
  }
}

/**
 * Play paywall UI throws a native Error 23 dialog when the current offering
 * has no store products. Skip presentation entirely in that case.
 */
async function hasPurchasableCurrentOffering(): Promise<boolean> {
  const Purchases = await loadPurchases();
  if (!Purchases || !configured) return false;

  try {
    const offerings = await Purchases.getOfferings();
    const packages = offerings.current?.availablePackages ?? [];
    return packages.length > 0;
  } catch (error) {
    if (__DEV__) {
      console.warn('[RevenueCat] getOfferings failed; skipping paywall:', error);
    }
    return false;
  }
}

function shouldSkipAutomaticPresentation(trigger: PaywallTrigger): boolean {
  if (!isAutomaticTrigger(trigger)) return false;

  if (automaticPaywallDismissedThisSession) {
    if (__DEV__) {
      console.log(
        `[RevenueCat] skipping automatic paywall (${trigger}): dismissed earlier this session`,
      );
    }
    return true;
  }

  return false;
}

/**
 * Shared presenter. `trigger` controls whether dismissal suppresses later automatic shows.
 * Explicit Pro-feature gates always use `explicit` and are never session-suppressed.
 */
async function presentProPaywallInternal(
  userId: string | null | undefined,
  trigger: PaywallTrigger,
): Promise<boolean> {
  if (!isRevenueCatEnabled()) return Platform.OS === 'android';
  if (paywallPresenting) return false;
  if (shouldSkipAutomaticPresentation(trigger)) return false;

  const { hasIronMilesProAccess } = await import('./proAccess');
  if (await hasIronMilesProAccess(userId)) return true;

  await configureRevenueCat();
  const UI = await loadRevenueCatUI();
  if (!UI || !configured) {
    if (__DEV__) {
      console.warn('[RevenueCat] paywall UI unavailable (needs a native/dev build)');
    }
    return false;
  }

  if (!(await hasPurchasableCurrentOffering())) {
    if (__DEV__) {
      console.warn('[RevenueCat] no current offering packages; skipping paywall');
    }
    return false;
  }

  paywallPresenting = true;
  try {
    await UI.presentPaywallIfNeeded({
      requiredEntitlementIdentifier: IRON_MILES_PRO_ENTITLEMENT,
    });
    const isPro = await hasIronMilesProAccess(userId);

    if (!isPro && isAutomaticTrigger(trigger)) {
      // Session-scoped only: free user can keep using the app after dismissing
      // an automatic paywall without immediate re-show. Explicit gates still work.
      automaticPaywallDismissedThisSession = true;
      if (__DEV__) {
        console.log(
          `[RevenueCat] automatic paywall dismissed (${trigger}); suppressing auto re-show this session`,
        );
      }
    }

    return isPro;
  } catch (error) {
    if (__DEV__) {
      console.warn('[RevenueCat] presentProPaywallInternal failed:', error);
    }
    // Android can throw here on user-cancel instead of resolving cleanly (e.g. the
    // user tapped X). Treat any failure on an automatic trigger the same as a
    // dismissal so the user is not trapped by a paywall that keeps erroring back
    // open. Explicit gates are unaffected (isAutomaticTrigger is false for them).
    if (isAutomaticTrigger(trigger)) {
      automaticPaywallDismissedThisSession = true;
    }
    return false;
  } finally {
    paywallPresenting = false;
  }
}

/**
 * Call on Route Complete after a finished workout. Presents the Pro paywall when
 * the user is not subscribed. Automatic trigger — session-suppressed after dismiss.
 */
export async function presentPaywallAfterWorkoutComplete(
  userId: string | null | undefined,
): Promise<void> {
  if (!isRevenueCatEnabled() || !userId) return;

  try {
    const { hasIronMilesProAccess } = await import('./proAccess');
    if (await hasIronMilesProAccess(userId)) return;
    await presentProPaywallInternal(userId, 'workout_complete');
  } catch (error) {
    if (__DEV__) {
      console.warn('[RevenueCat] presentPaywallAfterWorkoutComplete failed:', error);
    }
  }
}

/**
 * Present paywall when a Pro feature gate requires it (Generate / Fuel limits).
 * Always treated as an explicit user-initiated trigger — never session-suppressed
 * by a prior automatic dismissal, so it can keep appearing each time a free user
 * hits a Pro-only limit.
 */
export async function presentIronMilesProPaywallIfNeeded(
  userId?: string | null,
): Promise<boolean> {
  return presentProPaywallInternal(userId, 'explicit');
}

export type SubscribePaywallOutcome = 'active' | 'dismissed' | 'unavailable';

/**
 * Settings Subscribe button. Same paywall and entitlement as the feature gates.
 * `unavailable` means billing is off, the SDK did not configure, or the current
 * offering has no store products — distinct from the user closing the paywall.
 */
export async function presentSubscribePaywall(userId: string): Promise<SubscribePaywallOutcome> {
  if (!isRevenueCatEnabled()) return 'unavailable';

  const purchased = await presentIronMilesProPaywallIfNeeded(userId);
  if (purchased) return 'active';

  if (!configured || !(await hasPurchasableCurrentOffering())) return 'unavailable';
  return 'dismissed';
}

export type RestorePurchasesResult = {
  restored: boolean;
  message: string;
};

/**
 * Restore App Store / Play purchases for the current store account.
 * Safe no-op on web. Does not change entitlement identifiers.
 */
export async function restoreIronMilesPurchases(): Promise<RestorePurchasesResult> {
  if (!isNativeStorePlatform()) {
    return { restored: false, message: 'Purchases can only be restored on iPhone or Android.' };
  }
  if (!isRevenueCatEnabled()) {
    return { restored: false, message: 'Purchases are not available in this build.' };
  }

  await configureRevenueCat();
  const Purchases = await loadPurchases();
  if (!Purchases || !configured) {
    return {
      restored: false,
      message: 'Could not connect to the subscription service. Try again later.',
    };
  }

  try {
    const info = await Purchases.restorePurchases();
    const isPro = typeof info.entitlements.active[IRON_MILES_PRO_ENTITLEMENT] !== 'undefined';
    return {
      restored: isPro,
      message: isPro
        ? 'Iron Miles Pro has been restored.'
        : 'No previous Iron Miles Pro purchase was found for this store account.',
    };
  } catch (error) {
    if (__DEV__) {
      console.warn('[RevenueCat] restorePurchases failed:', error);
    }
    return {
      restored: false,
      message: 'Could not restore purchases. Check your connection and try again.',
    };
  }
}
