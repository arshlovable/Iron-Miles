import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Modal,
  BackHandler,
  Platform,
  Animated,
  Easing,
  Switch,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { formatRestClock } from '../lib/smartRestDuration';
import { useTimestampRestTimer } from '../hooks/useTimestampRestTimer';
import {
  getRestTimerHapticsEnabled,
  getRestTimerSoundEnabled,
  setRestTimerHapticsEnabled,
  setRestTimerSoundEnabled,
} from '../lib/restTimerPreferences';
import {
  isReduceMotionEnabled,
  playRestCompletionFeedback,
  refreshReduceMotionFlag,
  unloadRestChime,
} from '../lib/restCompletionFeedback';

// ─── Types ────────────────────────────────────────────────────────────────────

export type WorkoutExerciseItem = {
  exercise_id?: string;
  name: string;
  sets: number;
  reps: number;
  sets_assigned?: number | string;
  reps_assigned?: number | string;
  instruction_text?: string;
  video_url?: string;
  thumbnail_url?: string;
  equipment_type?: string;
  target_muscle?: string;
  movement_type?: 'reps' | 'time';
  repsRaw?: string;
  rest: number; // seconds
  equipmentTag?: string;
  movement_pattern?: string;
  category?: string;
  difficulty_level?: string;
  rest_reason?: string;
};

export type WorkoutInProgressProps = {
  exercises: WorkoutExerciseItem[];
  workoutTitle: string;
  workoutStyle?: string; // 'strength' | 'burn' | 'mobility'
  difficultyLevel?: string;
  onComplete: () => void;
  onExit: () => void;
  onViewDetails?: (exercise: WorkoutExerciseItem, index: number, total: number) => void;
};

// ─── Palette ─────────────────────────────────────────────────────────────────

const C = {
  bg: '#0C0B09',
  surface: '#13120F',
  surfaceEl: '#1C1A17',
  borderSubtle: '#2A2820',
  borderGold: '#5C4A1A',
  gold: '#E0C27C',
  goldBright: '#FFD700',
  goldMid: '#D4A843',
  goldDark: '#B89B5F',
  goldDim: '#5C4A1A',
  white: '#FFFFFF',
  offWhite: '#F0EADD',
  textSec: '#9A9080',
  textMuted: '#6B6355',
};

// ─── Micro feedback messages ──────────────────────────────────────────────────

const REP_FEEDBACK = ['10-4.', 'Clean rep.', 'Keep rolling.'];
const SET_FEEDBACK = ["That's a clean set."];
const REST_FEEDBACK = 'Hold up… breathe.';

type Phase = 'active' | 'resting' | 'transitioning';

function inferMovementType(rawReps: unknown): 'reps' | 'time' {
  const raw = String(rawReps ?? '').trim().toLowerCase();
  if (!raw) return 'reps';
  if (/(sec|secs|second|seconds|hold|min|mins|minute|minutes)/.test(raw)) return 'time';
  // Fallback heuristic for numeric durations like "30"
  if (/^\d+$/.test(raw) && Number(raw) >= 20) return 'time';
  return 'reps';
}

// ─── WorkoutInProgress ───────────────────────────────────────────────────────

export default function WorkoutInProgress({
  exercises,
  workoutTitle,
  workoutStyle,
  difficultyLevel = 'medium',
  onComplete,
  onExit,
  onViewDetails,
}: WorkoutInProgressProps) {
  const insets = useSafeAreaInsets();

  // Derived flags for goal-based rest behaviour
  const isMobility = (workoutStyle ?? '').toLowerCase().trim() === 'mobility';
  const isBurn = (workoutStyle ?? '').toLowerCase().trim() === 'burn';

  const [exerciseIndex, setExerciseIndex] = useState(0);
  const [currentSet, setCurrentSet] = useState(1);
  const [phase, setPhase] = useState<Phase>('active');
  const [exitPromptVisible, setExitPromptVisible] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [restReason, setRestReason] = useState<string | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [hapticsEnabled, setHapticsEnabled] = useState(true);
  const feedbackTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const feedbackIndexRef = useRef(0);
  const glowAnim = useRef(new Animated.Value(0)).current;
  const glowLoopRef = useRef<Animated.CompositeAnimation | null>(null);
  const completionFiredRef = useRef(false);

  const stopReadyPulse = useCallback(() => {
    glowLoopRef.current?.stop();
    glowLoopRef.current = null;
    glowAnim.setValue(0);
  }, [glowAnim]);

  const handleRestTimerComplete = useCallback(() => {
    if (completionFiredRef.current) return;
    completionFiredRef.current = true;
    void playRestCompletionFeedback();

    glowLoopRef.current?.stop();
    if (isReduceMotionEnabled()) {
      // Static gold ready state, no pulse.
      glowAnim.setValue(1);
      return;
    }
    glowAnim.setValue(0.15);
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(glowAnim, {
          toValue: 1,
          duration: 500,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: false,
        }),
        Animated.timing(glowAnim, {
          toValue: 0.2,
          duration: 500,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: false,
        }),
      ]),
      { iterations: 3 },
    );
    glowLoopRef.current = loop;
    loop.start(({ finished }) => {
      if (finished) glowAnim.setValue(1);
    });
  }, [glowAnim]);

  const {
    remainingSec,
    isRunning: restRunning,
    isPaused: restPaused,
    isComplete: restComplete,
    start: startRestTimer,
    pause: pauseRestTimer,
    resume: resumeRestTimer,
    addSeconds: addRestSeconds,
    skip: skipRestTimer,
    reset: resetRestTimer,
  } = useTimestampRestTimer({ onComplete: handleRestTimerComplete });

  // Hold countdown for timed stretches (mobility workouts only). Reuses the same timestamp-based
  // timer hook; finishing a hold never advances the workout, the user still taps LOG SET.
  const handleHoldComplete = useCallback(() => {
    void playRestCompletionFeedback();
  }, []);
  const {
    remainingSec: holdRemainingSec,
    isRunning: holdRunning,
    isPaused: holdPaused,
    isComplete: holdComplete,
    start: startHoldTimer,
    pause: pauseHoldTimer,
    resume: resumeHoldTimer,
    reset: resetHoldTimer,
  } = useTimestampRestTimer({ onComplete: handleHoldComplete });

  const current = exercises[exerciseIndex];
  const totalExercises = exercises.length;
  const lastSet = currentSet >= current.sets;
  const lastExercise = exerciseIndex >= totalExercises - 1;

  // ─── Cleanup timers on unmount ──────────────────────────────────────────────
  useEffect(() => {
    void refreshReduceMotionFlag();
    void (async () => {
      setSoundEnabled(await getRestTimerSoundEnabled());
      setHapticsEnabled(await getRestTimerHapticsEnabled());
    })();
    return () => {
      if (feedbackTimer.current) clearTimeout(feedbackTimer.current);
      stopReadyPulse();
      void unloadRestChime();
    };
  }, [stopReadyPulse]);

  // ─── Android hardware back ──────────────────────────────────────────────────
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setExitPromptVisible(true);
      return true;
    });
    return () => sub.remove();
  }, []);

  // ─── Feedback helper ────────────────────────────────────────────────────────
  const showFeedback = useCallback((msg: string) => {
    if (feedbackTimer.current) clearTimeout(feedbackTimer.current);
    setFeedback(msg);
    feedbackTimer.current = setTimeout(() => setFeedback(null), 1800);
  }, []);

  // ─── LOG SET ────────────────────────────────────────────────────────────────
  const handleLogSet = () => {
    resetHoldTimer();
    showFeedback(SET_FEEDBACK[0]);
    if (!lastSet) {
      completionFiredRef.current = false;
      stopReadyPulse();
      const restSecs = Math.max(0, current.rest);
      setRestReason(current.rest_reason ?? null);
      setPhase('resting');
      resetRestTimer();
      if (!isMobility && restSecs > 0) {
        startRestTimer(restSecs);
      }
    } else if (!lastExercise) {
      // last set of this exercise, but more exercises remain
      setPhase('transitioning');
    } else {
      // last set of last exercise — workout done
      onComplete();
    }
  };

  // ─── Start next set from REST phase ─────────────────────────────────────────
  const startNextSetFromRest = useCallback(() => {
    skipRestTimer();
    resetRestTimer();
    completionFiredRef.current = false;
    stopReadyPulse();
    setCurrentSet((s) => s + 1);
    setPhase('active');
  }, [resetRestTimer, skipRestTimer, stopReadyPulse]);

  // Adding time after rest has finished starts a fresh rest of that length and clears READY.
  const extendRest = (extraSec: number) => {
    if (restComplete) {
      completionFiredRef.current = false;
      stopReadyPulse();
      resetRestTimer();
      startRestTimer(extraSec);
      return;
    }
    addRestSeconds(extraSec);
  };

  // ─── Start next exercise from TRANSITIONING phase ────────────────────────────
  const handleStartNextExercise = () => {
    resetHoldTimer();
    setExerciseIndex((i) => i + 1);
    setCurrentSet(1);
    setPhase('active');
  };

  // ─── Exit handling ───────────────────────────────────────────────────────────
  const handleBackPress = () => setExitPromptVisible(true);
  const handleResume = () => setExitPromptVisible(false);
  const handleEndWorkout = () => {
    setExitPromptVisible(false);
    onExit();
  };

  // ─── Derived display ─────────────────────────────────────────────────────────
  const nextExercise = !lastExercise ? exercises[exerciseIndex + 1] : null;
  const movementType = current.movement_type ?? inferMovementType(current.repsRaw ?? current.reps);
  const perSide = /per side|each side|each leg|per leg/i.test(String(current.repsRaw ?? ''));
  const eachWay = /each way/i.test(String(current.repsRaw ?? ''));
  const unitBase = movementType === 'time' ? 'SECONDS' : 'REPS';
  const unitLabel = perSide ? `${unitBase} · PER SIDE` : eachWay ? `${unitBase} · EACH WAY` : unitBase;
  const holdEnabled = isMobility && movementType === 'time' && current.reps > 0;

  return (
    <SafeAreaView style={s.container} edges={['top']}>
      {/* Top bar */}
      <View style={s.topBar}>
        <TouchableOpacity onPress={handleBackPress} style={s.backBtn} activeOpacity={0.7}>
          <MaterialCommunityIcons name="chevron-left" size={30} color={C.white} />
        </TouchableOpacity>
        <Text style={s.stopLabel}>
          STOP {exerciseIndex + 1} OF {totalExercises}
        </Text>
        <View style={s.topBarRight} />
      </View>

      {/* Progress dots */}
      <View style={s.dotsRow}>
        {exercises.map((_, i) => (
          <View
            key={i}
            style={[
              s.dot,
              i === exerciseIndex && s.dotActive,
              i < exerciseIndex && s.dotDone,
            ]}
          />
        ))}
      </View>

      {/* ── ACTIVE phase ─────────────────────────────────────────────────────── */}
      {phase === 'active' && (
        <View style={[s.centerArea, { paddingBottom: insets.bottom + 120 }]}>
          <Text style={s.exerciseName}>{current.name}</Text>
          {onViewDetails ? (
            <TouchableOpacity
              onPress={() => onViewDetails(current, exerciseIndex, totalExercises)}
              activeOpacity={0.7}
              style={s.watchDemoBtn}
              accessibilityRole="button"
              accessibilityLabel="Watch exercise demo"
            >
              <Text style={s.watchDemoBtnText}>🎥 Watch Demo</Text>
            </TouchableOpacity>
          ) : null}
          <Text style={s.setLabel}>
            SET {currentSet} / {current.sets}
          </Text>
          <View style={s.repBlock}>
            <Text style={s.repNumber}>{current.reps}</Text>
            <Text style={s.repDivider}>/</Text>
            <Text style={s.repTotal}>{current.reps}</Text>
          </View>
          <Text style={s.repUnit}>{unitLabel}</Text>
          {holdEnabled ? (
            <View style={s.holdWrap}>
              {holdRunning || holdPaused || holdComplete ? (
                <Text
                  style={[s.holdTime, holdComplete && s.holdTimeDone]}
                  accessibilityLiveRegion="polite"
                >
                  {holdComplete ? 'HOLD COMPLETE' : formatRestClock(holdRemainingSec)}
                </Text>
              ) : null}
              <TouchableOpacity
                style={s.holdBtn}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel={
                  holdRunning ? 'Pause hold timer' : holdPaused ? 'Resume hold timer' : 'Start hold timer'
                }
                onPress={() => {
                  if (holdRunning) pauseHoldTimer();
                  else if (holdPaused) resumeHoldTimer();
                  else startHoldTimer(current.reps);
                }}
              >
                <Text style={s.holdBtnText}>
                  {holdRunning
                    ? 'PAUSE'
                    : holdPaused
                      ? 'RESUME'
                      : holdComplete
                        ? perSide
                          ? 'HOLD OTHER SIDE'
                          : 'HOLD AGAIN'
                        : `START ${current.reps}s HOLD`}
                </Text>
              </TouchableOpacity>
            </View>
          ) : null}
          <Text style={s.feedbackText}>{feedback ?? ' '}</Text>
        </View>
      )}

      {/* ── REST STOP / NEXT STRETCH phase ───────────────────────────────────── */}
      {phase === 'resting' && (
        <View style={[s.centerArea, { paddingBottom: insets.bottom + 188 }]}>
          <Text style={s.phaseHeading}>
            {isMobility ? 'NEXT ROUND' : isBurn ? 'QUICK RESET' : 'RECOVERY'}
          </Text>
          {!isMobility && restComplete ? (
            <Animated.View
              style={[
                s.readyCard,
                {
                  borderColor: glowAnim.interpolate({
                    inputRange: [0, 1],
                    outputRange: ['rgba(212,168,67,0.45)', 'rgba(255,215,0,1)'],
                  }),
                  shadowOpacity: glowAnim.interpolate({
                    inputRange: [0, 1],
                    outputRange: [0.25, 0.95],
                  }),
                },
              ]}
              accessibilityRole="text"
              accessibilityLiveRegion="polite"
              accessibilityLabel="Rest complete. Next set ready."
            >
              <Animated.View
                pointerEvents="none"
                style={[
                  s.readyGlow,
                  {
                    opacity: glowAnim.interpolate({
                      inputRange: [0, 1],
                      outputRange: [0.12, 0.55],
                    }),
                  },
                ]}
              />
              <Text style={s.readyTitle}>REST COMPLETE</Text>
              <Text style={s.readySub}>NEXT SET READY</Text>
            </Animated.View>
          ) : !isMobility ? (
            <View style={s.restTimerGlowWrap}>
              <Text style={s.restTimer}>{formatRestClock(remainingSec)}</Text>
            </View>
          ) : null}
          {!restComplete && restReason ? <Text style={s.restReasonText}>{restReason}</Text> : null}
          {!restComplete ? (
            <Text style={s.restSubtext}>
              {isMobility ? 'Breathe, ease out, then go again.' : REST_FEEDBACK}
            </Text>
          ) : null}
          {!isMobility ? (
            <View style={s.restControlRow}>
              {restRunning ? (
                <TouchableOpacity style={s.restChipBtn} onPress={pauseRestTimer} activeOpacity={0.8}>
                  <Text style={s.restChipText}>Pause</Text>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity
                  style={s.restChipBtn}
                  onPress={() => (restPaused || remainingSec > 0 ? resumeRestTimer() : startRestTimer(current.rest))}
                  activeOpacity={0.8}
                >
                  <Text style={s.restChipText}>{restPaused ? 'Resume' : 'Start'}</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity style={s.restChipBtn} onPress={() => extendRest(15)} activeOpacity={0.8}>
                <Text style={s.restChipText}>+15s</Text>
              </TouchableOpacity>
              <TouchableOpacity style={s.restChipBtn} onPress={() => extendRest(30)} activeOpacity={0.8}>
                <Text style={s.restChipText}>+30s</Text>
              </TouchableOpacity>
              <TouchableOpacity style={s.restChipBtn} onPress={startNextSetFromRest} activeOpacity={0.8}>
                <Text style={s.restChipText}>Skip</Text>
              </TouchableOpacity>
            </View>
          ) : null}
          <View style={s.feedbackPrefRow}>
            <View style={s.feedbackPrefItem}>
              <Text style={s.feedbackPrefLabel}>Sound</Text>
              <Switch
                value={soundEnabled}
                onValueChange={(v) => {
                  setSoundEnabled(v);
                  void setRestTimerSoundEnabled(v);
                }}
                thumbColor={soundEnabled ? C.goldMid : '#6A6358'}
                trackColor={{ false: '#3A372F', true: '#5A4820' }}
              />
            </View>
            <View style={s.feedbackPrefItem}>
              <Text style={s.feedbackPrefLabel}>Haptics</Text>
              <Switch
                value={hapticsEnabled}
                onValueChange={(v) => {
                  setHapticsEnabled(v);
                  void setRestTimerHapticsEnabled(v);
                }}
                thumbColor={hapticsEnabled ? C.goldMid : '#6A6358'}
                trackColor={{ false: '#3A372F', true: '#5A4820' }}
              />
            </View>
          </View>
        </View>
      )}

      {/* ── NEXT STOP / TRANSITIONING phase ─────────────────────────────────── */}
      {phase === 'transitioning' && (
        <View style={[s.centerArea, { paddingBottom: insets.bottom + 120 }]}>
          <Text style={s.phaseHeading}>NEXT STOP</Text>
          {nextExercise && (
            <Text style={s.exerciseName}>{nextExercise.name}</Text>
          )}
        </View>
      )}

      {/* ── Bottom action bar ─────────────────────────────────────────────────── */}
      <View style={[s.actionBar, { paddingBottom: Math.max(insets.bottom, 16) }]}>
        {phase === 'active' && (
          <TouchableOpacity style={s.primaryBtn} onPress={handleLogSet} activeOpacity={0.85}>
            <Text style={s.primaryBtnText}>LOG SET</Text>
          </TouchableOpacity>
        )}

        {phase === 'resting' && (
          <TouchableOpacity
            style={[s.primaryBtn, restComplete && !isMobility && s.primaryBtnReady]}
            onPress={startNextSetFromRest}
            activeOpacity={0.85}
          >
            <Text style={[s.primaryBtnText, restComplete && !isMobility && s.primaryBtnTextReady]}>
              {isMobility ? 'START NEXT ROUND' : 'START NEXT SET'}
            </Text>
          </TouchableOpacity>
        )}

        {phase === 'transitioning' && (
          <TouchableOpacity style={s.primaryBtn} onPress={handleStartNextExercise} activeOpacity={0.85}>
            <Text style={s.primaryBtnText}>START</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* ── Exit confirmation modal ───────────────────────────────────────────── */}
      <Modal
        visible={exitPromptVisible}
        transparent
        animationType="fade"
        statusBarTranslucent
      >
        <View style={s.modalOverlay}>
          <View style={s.modalCard}>
            <Text style={s.modalTitle}>End your run?</Text>
            <Text style={s.modalSubtext}>
              You are {exerciseIndex + 1} of {totalExercises} stops in.
            </Text>
            <TouchableOpacity style={s.modalResumeBtn} onPress={handleResume} activeOpacity={0.8}>
              <Text style={s.modalResumeBtnText}>Resume</Text>
            </TouchableOpacity>
            <TouchableOpacity style={s.modalEndBtn} onPress={handleEndWorkout} activeOpacity={0.8}>
              <Text style={s.modalEndBtnText}>End Workout</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },

  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    minHeight: 52,
  },
  backBtn: { padding: 4 },
  topBarRight: { width: 38 },
  stopLabel: {
    color: C.textSec,
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: 2,
  },

  dotsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: C.surfaceEl,
    borderWidth: 1,
    borderColor: C.borderSubtle,
  },
  dotActive: {
    backgroundColor: C.goldMid,
    borderColor: C.goldMid,
  },
  dotDone: {
    backgroundColor: C.goldDim,
    borderColor: C.goldDim,
  },

  centerArea: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    gap: 6,
  },
  exerciseName: {
    color: C.offWhite,
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: 0.6,
    textAlign: 'center',
    marginBottom: 4,
  },
  watchDemoBtn: {
    alignSelf: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    marginTop: 4,
    marginBottom: 14,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: C.borderGold,
    backgroundColor: 'rgba(92, 74, 26, 0.22)',
  },
  watchDemoBtnText: {
    color: C.gold,
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: 0.4,
    textAlign: 'center',
  },
  setLabel: {
    color: C.textSec,
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: 1.5,
  },

  repBlock: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
    marginTop: 4,
  },
  repNumber: {
    color: C.goldBright,
    fontSize: 96,
    fontWeight: '900',
    lineHeight: 100,
  },
  repDivider: {
    color: C.textMuted,
    fontSize: 40,
    fontWeight: '300',
  },
  repTotal: {
    color: C.textSec,
    fontSize: 48,
    fontWeight: '700',
  },
  repUnit: {
    color: C.textMuted,
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 3,
    marginTop: 2,
  },

  holdWrap: { alignItems: 'center', gap: 10, marginTop: 14 },
  holdTime: {
    color: C.goldBright,
    fontSize: 44,
    fontWeight: '900',
    letterSpacing: 1,
    fontVariant: ['tabular-nums'],
  },
  holdTimeDone: { color: C.gold, fontSize: 22, letterSpacing: 2 },
  holdBtn: {
    minHeight: 52,
    minWidth: 220,
    paddingHorizontal: 24,
    borderRadius: 26,
    borderWidth: 1,
    borderColor: C.borderGold,
    backgroundColor: 'rgba(92, 74, 26, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  holdBtnText: {
    color: C.gold,
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: 1.5,
  },

  feedbackText: {
    color: C.goldDark,
    fontSize: 16,
    fontStyle: 'italic',
    marginTop: 16,
    minHeight: 22,
  },

  phaseHeading: {
    color: C.gold,
    fontSize: 14,
    fontWeight: '900',
    letterSpacing: 4,
    marginBottom: 20,
  },
  restTimerGlowWrap: {
    borderWidth: 2,
    borderRadius: 18,
    borderColor: 'rgba(212,168,67,0.25)',
    paddingHorizontal: 22,
    paddingVertical: 8,
    marginBottom: 6,
  },
  readyCard: {
    borderWidth: 3,
    borderRadius: 16,
    paddingVertical: 22,
    paddingHorizontal: 28,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 280,
    overflow: 'hidden',
    backgroundColor: '#1A160C',
    shadowColor: C.goldBright,
    shadowRadius: 22,
    shadowOffset: { width: 0, height: 0 },
    elevation: 8,
    marginBottom: 8,
  },
  readyGlow: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(255, 215, 0, 0.55)',
  },
  readyTitle: {
    color: C.goldBright,
    fontSize: 30,
    fontWeight: '900',
    letterSpacing: 1.4,
    textAlign: 'center',
  },
  readySub: {
    color: C.offWhite,
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: 2.2,
    marginTop: 8,
    textAlign: 'center',
  },
  restTimer: {
    color: C.goldBright,
    fontSize: 72,
    fontWeight: '900',
    lineHeight: 78,
    fontVariant: ['tabular-nums'],
  },
  restReasonText: {
    color: C.textSec,
    fontSize: 14,
    letterSpacing: 0.4,
    marginTop: 4,
    textAlign: 'center',
  },
  restControlRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
    marginTop: 14,
  },
  restChipBtn: {
    borderWidth: 1,
    borderColor: C.borderGold,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: C.surface,
  },
  restChipText: {
    color: C.offWhite,
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  feedbackPrefRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 20,
    marginTop: 16,
  },
  feedbackPrefItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  feedbackPrefLabel: {
    color: C.textMuted,
    fontSize: 12,
    fontWeight: '600',
  },
  restSubtext: {
    color: C.textSec,
    fontSize: 16,
    fontStyle: 'italic',
    marginTop: 12,
  },

  actionBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 20,
    paddingTop: 12,
    backgroundColor: C.bg,
    alignItems: 'center',
  },

  primaryBtn: {
    width: '100%',
    maxWidth: 400,
    alignSelf: 'center',
    height: 76,
    borderRadius: 38,
    borderWidth: 2,
    borderColor: C.goldMid,
    backgroundColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnReady: {
    backgroundColor: C.goldMid,
  },
  primaryBtnText: {
    color: C.goldBright,
    fontSize: 24,
    fontWeight: '900',
    letterSpacing: 2.5,
  },
  primaryBtnTextReady: {
    color: C.bg,
  },

  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.78)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  modalCard: {
    width: '100%',
    backgroundColor: '#161410',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: C.borderGold,
    padding: 28,
    alignItems: 'center',
    gap: 12,
  },
  modalTitle: {
    color: C.white,
    fontSize: 24,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  modalSubtext: {
    color: C.textSec,
    fontSize: 14,
    textAlign: 'center',
    marginBottom: 8,
  },
  modalResumeBtn: {
    width: '100%',
    height: 52,
    borderRadius: 26,
    backgroundColor: C.goldMid,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalResumeBtnText: {
    color: C.bg,
    fontSize: 17,
    fontWeight: '900',
  },
  modalEndBtn: {
    width: '100%',
    height: 52,
    borderRadius: 26,
    borderWidth: 2,
    borderColor: '#8A867C',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
  },
  modalEndBtnText: {
    color: C.offWhite,
    fontSize: 17,
    fontWeight: '700',
  },
});
