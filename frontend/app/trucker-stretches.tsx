import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useAuth } from '../src/context/AuthContext';
import {
  STRETCH_ROUTINES,
  TRUCKER_STRETCH_SAFETY_NOTICE,
  estimateRoutineMinutes,
  formatPrescription,
} from '../src/data/truckerStretchRoutines';
import {
  createStretchRoutineWorkout,
  isRoutineStartable,
  resolveStretchRoutines,
  type ResolvedStretchItem,
  type ResolvedStretchRoutine,
} from '../src/lib/truckerStretches';

const C = {
  bg: '#0C0B09',
  surface: '#13120F',
  surfaceEl: '#1C1A17',
  borderGold: '#5C4A1A',
  borderSubtle: '#2A2820',
  gold: '#E0C27C',
  goldMid: '#D4A843',
  goldDark: '#B89B5F',
  goldDim: '#5C4A1A',
  offWhite: '#F0EADD',
  textSec: '#9A9080',
  textMuted: '#6B6355',
  bgDark: '#0C0B09',
};

/** Definition-only fallback so the screen is useful before (or without) the exercise lookup. */
function fallbackResolved(): ResolvedStretchRoutine[] {
  return STRETCH_ROUTINES.map((routine) => ({
    routine,
    items: [],
    missing: [],
    minutes: estimateRoutineMinutes(routine.items),
  }));
}

export default function TruckerStretchesScreen() {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [resolved, setResolved] = useState<ResolvedStretchRoutine[]>(fallbackResolved());
  const [busyId, setBusyId] = useState<string | null>(null);
  const startingRef = useRef(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setResolved(await resolveStretchRoutines());
    } catch (e) {
      console.warn('[trucker-stretches] resolve failed', e);
      setResolved(fallbackResolved());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const openExercise = useCallback((item: ResolvedStretchItem) => {
    const row = item.row;
    router.push({
      pathname: '/exercise-detail',
      params: {
        exerciseData: JSON.stringify({
          exercise_id: String(row.id ?? ''),
          name: String(row.name ?? item.name),
          equipment_type: String(row.equipment_type ?? 'bodyweight'),
          instruction_text: String(row.instruction_text ?? '').trim(),
          instruction: String(row.instruction_text ?? '').trim(),
          video_url: String(row.video_url ?? ''),
          thumbnail_url: String(row.thumbnail_url ?? ''),
          target_muscle: String(row.target_muscle ?? row.category ?? ''),
          sets_assigned: item.sets,
          reps_assigned: item.reps,
        }),
        stepCurrent: '1',
        stepTotal: '1',
      },
    });
  }, []);

  const startRoutine = useCallback(
    async (r: ResolvedStretchRoutine) => {
      if (startingRef.current) return;
      if (!user?.id) {
        Alert.alert('Sign in required', 'Sign in to start a stretch routine.');
        return;
      }
      startingRef.current = true;
      setBusyId(r.routine.id);
      try {
        const result = await createStretchRoutineWorkout(user.id, r);
        if ('error' in result) {
          Alert.alert('Could not start routine', result.error);
          return;
        }
        router.push({
          pathname: '/workout-ready',
          params: {
            generatedWorkoutId: result.generatedWorkoutId,
            difficultyLevel: 'easy',
            workoutStyle: 'mobility',
          },
        });
      } finally {
        startingRef.current = false;
        setBusyId(null);
      }
    },
    [user?.id],
  );

  const lookupDone = !loading;
  const noneAvailable = lookupDone && resolved.every((r) => !isRoutineStartable(r));

  return (
    <SafeAreaView style={s.container} edges={['top']}>
      <View style={s.topBar}>
        <TouchableOpacity
          onPress={() => router.back()}
          style={s.backBtn}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <MaterialCommunityIcons name="chevron-left" size={28} color={C.goldMid} />
        </TouchableOpacity>
        <Text style={s.topTitle}>TRUCKER STRETCHES</Text>
        <View style={{ width: 40 }} />
      </View>
      <View style={s.topGoldLine} />

      <ScrollView
        testID="trucker-stretches-scroll"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={s.scrollContent}
      >
        <Text style={s.pageTitle}>Quick routines for long hauls</Text>
        <Text style={s.subtitle}>Pick a routine for your break. Short, simple, no gear needed.</Text>

        <View style={s.safetyCard} accessibilityRole="alert">
          <MaterialCommunityIcons name="shield-check-outline" size={20} color={C.goldMid} />
          <Text style={s.safetyText}>{TRUCKER_STRETCH_SAFETY_NOTICE}</Text>
        </View>

        {noneAvailable ? (
          <View style={s.unavailableCard}>
            <Text style={s.unavailableTitle}>Routines are unavailable right now.</Text>
            <Text style={s.unavailableSub}>Check your connection and try again.</Text>
            <TouchableOpacity style={s.retryBtn} onPress={() => void load()} activeOpacity={0.85}>
              <Text style={s.retryBtnText}>Try Again</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {resolved.map((r) => {
          const startable = lookupDone && isRoutineStartable(r);
          const count = r.items.length > 0 ? r.items.length : r.routine.items.length;
          const busy = busyId === r.routine.id;
          const partial = lookupDone && startable && r.missing.length > 0;
          return (
            <View key={r.routine.id} style={s.card} testID={`stretch-routine-${r.routine.id}`}>
              <View style={s.cardHead}>
                <View style={s.iconWrap}>
                  <MaterialCommunityIcons name={r.routine.icon as any} size={22} color={C.goldMid} />
                </View>
                <View style={s.headText}>
                  <Text style={s.cardTitle}>{r.routine.title}</Text>
                  <Text style={s.cardMeta}>
                    ~{r.minutes} min · {count} {count === 1 ? 'stretch' : 'stretches'}
                  </Text>
                </View>
              </View>
              <Text style={s.cardDesc}>{r.routine.description}</Text>

              {r.items.length > 0 ? (
                <View style={s.itemList}>
                  {r.items.map((item, i) => (
                    <TouchableOpacity
                      key={`${item.name}-${i}`}
                      style={s.itemRow}
                      activeOpacity={0.7}
                      onPress={() => openExercise(item)}
                      accessibilityRole="button"
                      accessibilityLabel={`${item.name}, ${formatPrescription(item)}. View demo`}
                    >
                      <Text style={s.itemIndex}>{i + 1}</Text>
                      <View style={s.itemInfo}>
                        <Text style={s.itemName}>{item.name}</Text>
                        <Text style={s.itemRx}>{formatPrescription(item)}</Text>
                      </View>
                      <MaterialCommunityIcons name="play-circle-outline" size={20} color={C.goldDark} />
                    </TouchableOpacity>
                  ))}
                </View>
              ) : null}

              {partial ? (
                <Text style={s.noteText}>
                  Some stretches are unavailable right now, so this routine is a little shorter.
                </Text>
              ) : null}
              {lookupDone && !startable ? (
                <Text style={s.noteText}>Not available right now.</Text>
              ) : null}

              <TouchableOpacity
                testID={`start-routine-${r.routine.id}`}
                style={[s.startBtn, (!startable || busyId !== null) && s.startBtnDisabled]}
                activeOpacity={0.85}
                disabled={!startable || busyId !== null}
                onPress={() => void startRoutine(r)}
                accessibilityRole="button"
                accessibilityLabel={`Start routine: ${r.routine.title}`}
              >
                {busy || (loading && !lookupDone) ? (
                  <ActivityIndicator color={C.bgDark} size="small" />
                ) : (
                  <Text style={s.startBtnText}>Start Routine</Text>
                )}
              </TouchableOpacity>
            </View>
          );
        })}

        <View style={{ height: 32 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    paddingVertical: 8,
  },
  backBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  topTitle: {
    flex: 1,
    textAlign: 'center',
    fontSize: 12,
    fontWeight: '800',
    color: C.gold,
    letterSpacing: 2,
  },
  topGoldLine: { height: 1, backgroundColor: C.goldDim, opacity: 0.45, marginHorizontal: 14 },
  scrollContent: { paddingHorizontal: 14, paddingTop: 16, paddingBottom: 16 },
  pageTitle: {
    fontSize: 22,
    fontWeight: '900',
    color: C.offWhite,
    letterSpacing: 0.5,
    marginBottom: 6,
  },
  subtitle: { fontSize: 13, color: C.textSec, lineHeight: 19, marginBottom: 16 },

  safetyCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.borderGold,
    borderRadius: 6,
    paddingVertical: 12,
    paddingHorizontal: 14,
    marginBottom: 20,
  },
  safetyText: { flex: 1, fontSize: 12, lineHeight: 18, color: C.offWhite, fontWeight: '600' },

  unavailableCard: {
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.borderSubtle,
    borderRadius: 6,
    padding: 16,
    alignItems: 'center',
    gap: 6,
    marginBottom: 16,
  },
  unavailableTitle: { fontSize: 14, fontWeight: '800', color: C.offWhite, textAlign: 'center' },
  unavailableSub: { fontSize: 12, color: C.textMuted, textAlign: 'center' },
  retryBtn: {
    marginTop: 8,
    minHeight: 44,
    paddingHorizontal: 20,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: C.goldDim,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryBtnText: { color: C.goldMid, fontWeight: '800', letterSpacing: 1 },

  card: {
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.borderSubtle,
    borderRadius: 6,
    padding: 14,
    marginBottom: 16,
    gap: 12,
  },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  iconWrap: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: C.surfaceEl,
    borderWidth: 1,
    borderColor: C.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headText: { flex: 1 },
  cardTitle: { fontSize: 16, fontWeight: '800', color: C.offWhite, marginBottom: 2 },
  cardMeta: { fontSize: 12, fontWeight: '700', color: C.goldDark, letterSpacing: 0.3 },
  cardDesc: { fontSize: 13, color: C.textSec, lineHeight: 19 },

  itemList: { gap: 2 },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    paddingVertical: 6,
    gap: 12,
    borderTopWidth: 1,
    borderTopColor: C.borderSubtle,
  },
  itemIndex: { width: 18, fontSize: 12, fontWeight: '900', color: C.goldMid, textAlign: 'center' },
  itemInfo: { flex: 1 },
  itemName: { fontSize: 14, fontWeight: '700', color: C.offWhite },
  itemRx: { fontSize: 12, color: C.textMuted, marginTop: 1 },
  noteText: { fontSize: 12, color: C.textMuted, fontStyle: 'italic' },

  startBtn: {
    backgroundColor: C.goldMid,
    borderRadius: 6,
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
  },
  startBtnDisabled: { opacity: 0.45 },
  startBtnText: { fontSize: 15, fontWeight: '800', color: C.bgDark, letterSpacing: 0.5 },
});
