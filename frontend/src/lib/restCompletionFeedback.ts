import { AccessibilityInfo, Platform } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Audio } from 'expo-av';
import {
  getRestTimerHapticsEnabled,
  getRestTimerSoundEnabled,
} from './restTimerPreferences';

let reduceMotionCached: boolean | null = null;
let soundLoading: Promise<void> | null = null;
let chimeSound: Audio.Sound | null = null;
let secondPulseTimer: ReturnType<typeof setTimeout> | null = null;

async function ensureChimeLoaded(): Promise<Audio.Sound | null> {
  if (Platform.OS === 'web') return null;
  if (chimeSound) return chimeSound;
  if (soundLoading) {
    await soundLoading;
    return chimeSound;
  }
  soundLoading = (async () => {
    try {
      await Audio.setAudioModeAsync({
        playsInSilentModeIOS: false,
        shouldDuckAndroid: true,
        interruptionModeAndroid: 2,
        interruptionModeIOS: 2,
      });
      const { sound } = await Audio.Sound.createAsync(
        // Short bundled notification tone (add assets/sounds/rest-chime.wav in the app bundle).
        // If the asset is missing at build time, sound playback is skipped gracefully.
        require('../../assets/sounds/rest-chime.wav'),
        { volume: 0.9, shouldPlay: false },
      );
      chimeSound = sound;
    } catch {
      chimeSound = null;
    }
  })();
  await soundLoading;
  return chimeSound;
}

export async function refreshReduceMotionFlag(): Promise<boolean> {
  try {
    reduceMotionCached = await AccessibilityInfo.isReduceMotionEnabled();
  } catch {
    reduceMotionCached = false;
  }
  return reduceMotionCached;
}

export function isReduceMotionEnabled(): boolean {
  return reduceMotionCached === true;
}

export async function playRestCompletionFeedback(): Promise<void> {
  const [soundOn, hapticsOn] = await Promise.all([
    getRestTimerSoundEnabled(),
    getRestTimerHapticsEnabled(),
  ]);

  if (hapticsOn && Platform.OS !== 'web') {
    // Two distinct pulses. Platforms map impact styles differently; both are short, not continuous.
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } catch {
      // no-op
    }
    if (secondPulseTimer) clearTimeout(secondPulseTimer);
    secondPulseTimer = setTimeout(() => {
      secondPulseTimer = null;
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
    }, 220);
  }

  if (!soundOn || Platform.OS === 'web') return;

  const sound = await ensureChimeLoaded();
  if (!sound) return;

  try {
    await sound.setPositionAsync(0);
    await sound.playAsync();
  } catch {
    // Background / audio focus — fail silently.
  }
}

export async function unloadRestChime(): Promise<void> {
  if (secondPulseTimer) {
    clearTimeout(secondPulseTimer);
    secondPulseTimer = null;
  }
  if (!chimeSound) return;
  try {
    await chimeSound.unloadAsync();
  } catch {
    // no-op
  }
  chimeSound = null;
  soundLoading = null;
}