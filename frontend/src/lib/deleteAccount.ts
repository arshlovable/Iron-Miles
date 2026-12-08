import { supabase } from './supabase';

export type DeleteAccountResult =
  | { success: true }
  | { success: false; message: string };

/**
 * Invokes the `delete-account` edge function, which identifies the caller
 * strictly from their own session and permanently deletes the Auth user.
 * Database FK cascades (see migrations) remove all associated Iron Miles
 * data. Does not touch RevenueCat/Google Play billing.
 */
export async function requestAccountDeletion(): Promise<DeleteAccountResult> {
  try {
    const { data, error } = await supabase.functions.invoke('delete-account', {
      body: {},
    });

    if (error) {
      let detailedMessage = error.message || 'Could not delete account. Please try again.';
      try {
        const errorBody = await (error as any)?.context?.json?.();
        if (errorBody?.error && typeof errorBody.error === 'string') {
          detailedMessage = errorBody.error;
        }
      } catch {
        // fall back to SDK message
      }
      return { success: false, message: detailedMessage };
    }

    if (!data?.success) {
      return { success: false, message: 'Account deletion did not complete. Please try again.' };
    }

    return { success: true };
  } catch (error) {
    return {
      success: false,
      message: error instanceof Error ? error.message : 'Could not delete account. Please try again.',
    };
  }
}

/** Clears device-local Iron Miles keys after a successful account deletion. */
export async function clearLocalAccountData(): Promise<void> {
  try {
    const AsyncStorage = (await import('@react-native-async-storage/async-storage')).default;
    await AsyncStorage.multiRemove([
      'iron_miles_onboarding_v1_complete',
      'iron_miles_pref_weight_unit',
      'iron_miles_pref_distance_unit',
      'rc_first_workout_completed_v1',
    ]);
  } catch {
    // best-effort cleanup only
  }
}
