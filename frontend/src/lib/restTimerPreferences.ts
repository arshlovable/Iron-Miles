import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY_SOUND = 'iron_miles_rest_timer_sound_enabled';
const KEY_HAPTICS = 'iron_miles_rest_timer_haptics_enabled';

export async function getRestTimerSoundEnabled(): Promise<boolean> {
  const v = await AsyncStorage.getItem(KEY_SOUND);
  if (v === null) return true;
  return v === '1' || v === 'true';
}

export async function setRestTimerSoundEnabled(enabled: boolean): Promise<void> {
  await AsyncStorage.setItem(KEY_SOUND, enabled ? 'true' : 'false');
}

export async function getRestTimerHapticsEnabled(): Promise<boolean> {
  const v = await AsyncStorage.getItem(KEY_HAPTICS);
  if (v === null) return true;
  return v === '1' || v === 'true';
}

export async function setRestTimerHapticsEnabled(enabled: boolean): Promise<void> {
  await AsyncStorage.setItem(KEY_HAPTICS, enabled ? 'true' : 'false');
}