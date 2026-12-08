# Iron Miles — Temporary Paywall QA Mode Plan

**Status:** Approved plan (not yet implemented)  
**App:** Iron Miles (React Native / Expo)  
**Date:** 14 September 2026  
**Scope:** Isolated, Expo/`__DEV__`-only paywall preview for QA before Google Play / RevenueCat credentials fully propagate.

---

## Goal

Create a **temporary, safe Paywall QA Mode** so the paywall UI and subscription-flow logic can be previewed and tested **without live Google Play offerings**.

This mode must not become the production billing path.

---

## Constraints

- Do **not** remove or rewrite the real RevenueCat integration.
- Do **not** break production billing code.
- Do **not** hardcode test behavior into the normal user flow permanently.
- Keep all QA logic clearly isolated and easy to delete later.
- Do **not** expose any secret keys.
- Do **not** change Supabase auth or unrelated architecture.
- Preserve current styling and navigation.
- Use the existing env/config system; do not invent a large new one.
- Production builds must default QA **off**.
- No unrelated refactors.

---

## Current production audit

Production does **not** have a custom Iron Miles paywall screen. The billing UI is RevenueCat Paywalls.

| Piece | Location |
|---|---|
| Paywall UI | Native overlay via `react-native-purchases-ui` `presentPaywallIfNeeded` in `frontend/src/lib/revenueCat.ts` (`presentProPaywallInternal`) |
| Offerings fetch | `Purchases.getOfferings()` in `hasPurchasableCurrentOffering()` — empty packages skip the paywall |
| Pro check | `frontend/src/lib/proAccess.ts` → `hasIronMilesProAccess()` = `pro_override` **OR** RevenueCat entitlement `iron_miles_pro` |
| Purchase / restore | Inside the native RevenueCat overlay. The app has **no** `purchasePackage` / `restorePurchases` calls |
| Triggers | App open/resume (`frontend/src/lib/useRevenueCat.ts`); Route Complete (`frontend/app/workout-complete.tsx`); generate/fuel gates (`frontend/src/lib/premiumGates.ts`) |

**Prices:** No monthly/annual price is defined in the repo. QA will use obvious mock strings (`$9.99/mo`, `$79.99/yr`) with comments stating they are not store prices.

**Implication:** There is no production paywall component to reuse. QA will add an **isolated Iron Miles-styled paywall** used only when QA mode is on. Production still uses RevenueCat Paywalls UI unchanged.

**Runtime:** QA preview runs in **Expo / `__DEV__` only**. A production AAB cannot show it even if the constant is left `true`.

---

## Architecture

```
Paywall trigger
        |
        v
  isPaywallQaMode()?
        |
   yes (DEV only) ----------------> Isolated QA paywall screen
        |                           (mock packages, no Play Billing)
        |
        no  -----------------------> RevenueCat presentPaywallIfNeeded
                                     (unchanged production path)
```

---

## Implementation plan

### 1. Flag — `frontend/src/lib/paywallQaMode.ts` (new)

Single obvious file. Easy to turn off later.

- `PAYWALL_QA_MODE = true` with a large warning comment: never ship this as the real billing path; turn off when Play/RevenueCat is live.
- `isPaywallQaMode()` = `PAYWALL_QA_MODE && __DEV__`
- In-memory mock Pro + next purchase outcome: `success` / `cancel` / `failure`
- Mock packages:
  - Monthly — identifier `monthly`, display name `Monthly`, price `$9.99` (temporary mock)
  - Annual — identifier `annual`, display name `Annual`, price `$79.99` (temporary mock)
- Helpers: `resetMockPro()`, `setNextMockPurchaseOutcome()`
- **Do not** write to AsyncStorage, Supabase, or RevenueCat

### 2. QA paywall UI — `frontend/app/paywall-qa.tsx` (new)

- Modal route using Iron Miles Settings palette (`#0C0B09` / gold)
- Monthly / Annual cards, feature list, Start Pro CTA, Restore, Close
- CTA does **not** call Google Play Billing
- Success: Alert `"Mock purchase successful"` → in-memory Pro → close
- Cancel / failure: Alert only, stay free
- Restore success: in-memory Pro + Alert

Register the screen in `frontend/app/_layout.tsx`. Do **not** add it to the hamburger menu or normal navigation.

### 3. Hook production entry points (smallest safe branches)

- `frontend/src/lib/revenueCat.ts` → `presentProPaywallInternal`: if QA mode, navigate to `/paywall-qa` and skip offerings / native RC UI
- `frontend/src/lib/proAccess.ts` → `hasIronMilesProAccess`: if QA mode, ignore the “RevenueCat disabled = everyone is Pro” shortcut; return mock Pro **or** real `pro_override` / RevenueCat
- Existing open / complete / generate / fuel triggers stay as-is and will open the QA paywall while the flag is on

### 4. QA controls — `frontend/app/settings.tsx`

Visible **only** when `isPaywallQaMode()` is true. Not part of normal production UI.

- Open Paywall
- Reset Mock Pro
- Simulate Purchase Failure
- Simulate Purchase Cancel
- Simulate Restore Success

---

## How to test (after implementation)

1. Set `PAYWALL_QA_MODE = true` in `frontend/src/lib/paywallQaMode.ts`.
2. Run Expo: `npx expo start` from `frontend/`.
3. Open **Settings → PAYWALL QA → Open Paywall**.
4. Select Monthly or Annual → **Start Pro** → mock success → Pro unlocks generate/fuel limits.
5. **Reset Mock Pro**, then set Simulate Cancel / Failure before tapping Start Pro.
6. **Restore Success** from Settings or the paywall Restore button.

### States covered

- Free user → paywall opens
- Monthly selected
- Annual selected
- Purchase success
- Purchase cancelled
- Purchase failure
- Restore purchases success
- Close paywall
- Pro-unlocked UI after mock success

---

## How to turn it off

When Google Play / RevenueCat is ready:

1. Set `PAYWALL_QA_MODE = false` in `frontend/src/lib/paywallQaMode.ts`.
2. Production AABs already ignore QA because of `__DEV__`.

Optional later cleanup: delete `paywallQaMode.ts`, `paywall-qa.tsx`, the Settings QA section, and the two QA branches in `revenueCat.ts` / `proAccess.ts`.

---

## Files to change

| File | Change |
|---|---|
| `frontend/src/lib/paywallQaMode.ts` | **New** — flag, mock packages, in-memory state |
| `frontend/app/paywall-qa.tsx` | **New** — isolated QA paywall screen |
| `frontend/app/_layout.tsx` | Register `/paywall-qa` modal |
| `frontend/src/lib/revenueCat.ts` | QA branch in `presentProPaywallInternal` only |
| `frontend/src/lib/proAccess.ts` | QA branch in `hasIronMilesProAccess` only |
| `frontend/app/settings.tsx` | PAYWALL QA section, visible only in QA mode |

**Not changed:** RevenueCat products, Play billing, `pro_override`, Supabase auth, generate/fuel gate limits, EAS profiles.

---

## Out of scope

- No EAS rebuild for this QA work
- No RevenueCat dashboard or Play Console credential changes
- No writing fake entitlements to Supabase
- No persisting mock Pro across reinstall

---

*SharkForge Studio — Iron Miles internal engineering document*
