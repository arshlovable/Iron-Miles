# Iron Miles — iOS Phase 1 Code Preparation

**Date:** 21 September 2026  
**Scope:** Code and Expo/EAS config only. No iOS EAS build was run.  
**Constraint:** Android production (Play billing, package ID, OneSignal, AAB flow) must remain unchanged.

This document records what was implemented for App Store *code-side* readiness, what was intentionally not changed, and which external credentials you still need to obtain.

---

## Purpose

Prepare the existing Expo/React Native app (`com.ironmiles.app`) for a future iOS production build without:

- Breaking Android RevenueCat / Google Play
- Inventing Apple, RevenueCat, OneSignal, or App Store Connect credentials
- Submitting or building an IPA yet

---

## Bundle identity (unchanged)

| Field | Value |
|--------|--------|
| iOS bundle identifier | `com.ironmiles.app` |
| Android package | `com.ironmiles.app` |
| App version | `1.0.0` |
| iOS `buildNumber` | `1` (EAS production `autoIncrement` will bump this on the first iOS build) |
| Android `versionCode` | `9` |
| EAS project ID | `88c1170d-fc1a-4080-898f-2cf1980f0ec0` |
| URL scheme | `ironmiles` |

---

## A. Files modified

| File | Change |
|------|--------|
| `frontend/app.json` | Added `ios.infoPlist.ITSAppUsesNonExemptEncryption: false`. Left `aps-environment` default as `development`. Bundle ID unchanged. |
| `frontend/app.config.js` | On EAS profile `production`: set `aps-environment` to `production` and OneSignal plugin `mode` to `production`. Preview/local stay `development`. |
| `frontend/scripts/eas-ios-production.js` | **New.** Runs `eas build --profile production --platform ios --non-interactive`. Does **not** submit to App Store Connect. |
| `frontend/package.json` | Added script `eas:ios:production`. Android scripts unchanged. |
| `frontend/.env.example` | Documented empty `EXPO_PUBLIC_REVENUECAT_IOS_API_KEY`. No real keys. |
| `frontend/src/lib/revenueCat.ts` | Platform-specific public SDK keys; web does not init; missing iOS config fails closed (not Pro); added `restoreIronMilesPurchases()`. |
| `frontend/src/lib/proAccess.ts` | Android preview (RC flag off) still ungated. iOS no longer auto-grants Pro. |
| `frontend/src/lib/premiumGates.ts` | Removed `Platform.OS !== 'android'` unlimited-Pro bypass. |
| `frontend/src/lib/useRevenueCat.ts` | Comment only: init on Android and iOS when enabled. |
| `frontend/app/settings.tsx` | iOS-only **Restore Purchases** row. Privacy Policy and Terms of Service unchanged. |

**Not modified:** `frontend/eas.json` (production already had `ios.simulator: false`; Android submit block left as-is so no fake Apple IDs were added).

---

## B. What the code now does

### Export compliance

`ITSAppUsesNonExemptEncryption` is `false` in Expo iOS `infoPlist`. Use this only because the app does not add proprietary encryption beyond HTTPS/TLS and standard SDK crypto. If that ever changes, this flag must be revisited.

### Push entitlement

| Build | `aps-environment` | OneSignal plugin mode |
|--------|-------------------|------------------------|
| Local / preview | `development` | `development` |
| EAS `production` | `production` | `production` |

Android OneSignal options (`disableLocation`, etc.) were not changed.

### RevenueCat

| Platform | Public SDK key env | When flag is off (`EXPO_PUBLIC_REVENUECAT_ENABLED` not true) | When flag is on but key/config missing |
|----------|--------------------|---------------------------------------------------------------|----------------------------------------|
| Android | `EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY` (`goog_...`) | Ungated (existing preview APK behavior) | Not Pro (`false`) |
| iOS | `EXPO_PUBLIC_REVENUECAT_IOS_API_KEY` (`appl_...`) | **Not** Pro | **Not** Pro (fail closed) |
| Web | none | Native RC not initialized | Native RC not initialized |

Entitlement id is still `iron_miles_pro`. Product IDs were not invented.

Release builds still ignore `test_` keys (Android message: use `goog_...`; iOS message: use `appl_...`).

### Restore Purchases

- Implementation: `restoreIronMilesPurchases()` in `revenueCat.ts` (RevenueCat `restorePurchases()`).
- UI: Settings → Support → **Restore Purchases** on **iOS only**.
- Android Settings UI was not given a new row, so Play UX is unchanged.

### Paywall legal access (no paywall redesign)

In-app (already present, still present):

- Settings → Privacy Policy → `/privacy-policy`
- Settings → Terms of Service → `/terms-of-service`

Public URLs for App Store / RevenueCat dashboard:

- Privacy: `https://ironmiles.app/privacypolicy`
- Support: `https://ironmiles.app/support`

Legal links on the **RevenueCat-hosted paywall template** must still be set in the RevenueCat dashboard (not in app code).

### Supabase (no auth code changes)

- Native `signUp` does **not** set `emailRedirectTo` (web only).
- `detectSessionInUrl` is web-only.
- Code comments assume email confirmation is **disabled** (immediate session).

If confirmation stays off: no iOS deep-link change is required.

If you later enable confirmation, you would need:

1. Supabase Auth redirect URL such as `ironmiles://` or `ironmiles://auth/callback`
2. Native `emailRedirectTo` on `signUp`
3. Session detection / Linking handler for that callback  

That work was **not** done in Phase 1.

---

## C. How to run an iOS production build (later)

Do **not** run this until Apple + EAS credentials exist.

```bash
cd frontend
npm run eas:ios:production
```

This only **builds**. It does not submit.

Submit later, after App Store Connect IDs exist:

```bash
cd frontend
npx eas-cli submit --platform ios --profile production
```

(`eas.json` does not yet contain an `ios` submit block.)

---

## D. Validation that was run

| Check | Result |
|--------|--------|
| Expo config resolve | Success. Bundle ID `com.ironmiles.app`. Encryption flag false. Production APNs `production`. |
| Android identity | `package` `com.ironmiles.app`, `versionCode` 9, adaptive icon background `#1A1A1A`. |
| TypeScript | Only pre-existing error: `app/(tabs)/index.tsx` `movement_type` (`string` vs `"time" \| "reps"`). No new errors from Phase 1 files. |
| Icon | `frontend/images/icon.png`: 1024×1024, **RGBA (has alpha channel)**, but **every pixel is fully opaque**. Apple can still reject icons that include an alpha channel. Asset was **not** redesigned. |
| EAS iOS build | **Not run.** |

---

## E. RevenueCat external setup still required

Set in **EAS production** environment (do not commit the value):

- `EXPO_PUBLIC_REVENUECAT_IOS_API_KEY` — Apple public SDK key from RevenueCat (`appl_...`, not `test_`).

Dashboard / App Store (later):

1. RevenueCat **iOS** app with bundle ID `com.ironmiles.app`
2. App Store Server API / In-App Purchase key connected in RevenueCat
3. App Store products attached to entitlement `iron_miles_pro` and the **current** Offering
4. Paywall template footer: Privacy `https://ironmiles.app/privacypolicy` and Terms (in-app `/terms-of-service`; no separate public TOS URL unless you add one)
5. App Store Connect: Paid Applications Agreement, subscription products, sandbox testers

**Important:** production EAS already sets `EXPO_PUBLIC_REVENUECAT_ENABLED=true` for **both** platforms. An iOS production binary **without** the iOS API key and without App Store products will:

- **not** grant Pro
- apply free-tier generate/fuel limits
- skip the paywall if there are no packages

Set the iOS key (and products) before shipping paid iOS, or accept free-tier-only iOS until then.

---

## F. OneSignal / APNs external setup still required

Code-side production APNs entitlement is done. You still need:

**Apple Developer**

- App ID `com.ironmiles.app` with Push Notifications enabled
- APNs **.p8** key (Key ID + Team ID)
- App Group `group.com.ironmiles.app.onesignal` (injected by `onesignal-expo-plugin` for the NSE)

**OneSignal dashboard**

- Enable iOS; upload the APNs p8; bundle ID `com.ironmiles.app`
- Same `EXPO_PUBLIC_ONESIGNAL_APP_ID` as Android if it is one OneSignal app

**EAS**

- iOS credentials/provisioning that include the notification service extension:  
  `com.ironmiles.app.OneSignalNotificationServiceExtension`

No APNs key was created or guessed in this phase.

---

## G. Apple / EAS credentials still required

Obtain these before the first iOS build/submit. Do not put them in git.

| Credential | Where it comes from |
|------------|---------------------|
| Apple ID (App Store Connect user email) | Apple ID used for ASC |
| Apple Team ID (10 characters) | [developer.apple.com](https://developer.apple.com) → Membership |
| App Store Connect App ID (`ascAppId`, numeric) | App Store Connect → App Information |
| App Store Connect API key (Issuer ID, Key ID, `.p8`) | ASC → Users and Access → Integrations |
| iOS Distribution certificate + provisioning profile | `eas credentials --platform ios` (or let EAS generate) |

After you have them, an `ios` block can be added under `eas.json` → `submit.production`.

---

## H. Blockers before first iOS EAS build

1. Apple Developer team and App ID `com.ironmiles.app`
2. EAS iOS credentials (cert + profiles)
3. First `eas build --platform ios` will fail until (1) and (2) exist
4. Push will not *deliver* until APNs is configured in OneSignal (the binary can still build)
5. Paid iOS: `EXPO_PUBLIC_REVENUECAT_IOS_API_KEY` + App Store products + RevenueCat iOS app
6. Optional: export the app icon as RGB without an alpha channel if App Store processing complains

---

## I. What was explicitly not done

- No iOS EAS production build or submit
- No fake Apple Team ID, ASC App ID, RevenueCat iOS key, or APNs key
- No Android RevenueCat / Play / package / OneSignal production behavior change
- No Apple subscription product IDs invented
- No paywall UI redesign
- No speculative Supabase auth/deep-link implementation
- No icon replacement
- No Sign in with Apple (not required for email/password-only auth)

---

## Quick command reference

```bash
# Generate / check Expo config (local)
cd frontend
npx expo config --type public

# Future: production iOS IPA only (do not run until credentials exist)
npm run eas:ios:production

# Android production AAB (unchanged)
npm run eas:android:production
```
