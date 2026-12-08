import React from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialCommunityIcons, MaterialIcons } from '@expo/vector-icons';
import type { FuelRhythmSummary, RhythmDay } from '../lib/fuel-rhythm';

type Props = {
  visible: boolean;
  onClose: () => void;
  summary: FuelRhythmSummary | null;
  /** True once the 6-day history has loaded; before that the week would look falsely empty. */
  ready: boolean;
  error: boolean;
  onRetry: () => void;
};

function dayAccessibilityLabel(d: RhythmDay, target: number): string {
  const when = d.isToday ? `${d.weekdayLong} (today)` : d.weekdayLong;
  switch (d.status) {
    case 'complete':
      return `${when}: ${d.progressLabel} meals. Complete.`;
    case 'before_account':
      return `${when}: before you joined.`;
    default:
      return `${when}: ${d.progressLabel} meals of ${target}. Partial.`;
  }
}

function DayCell({ day, target }: { day: RhythmDay; target: number }) {
  const complete = day.status === 'complete';
  const before = day.status === 'before_account';
  return (
    <View style={s.dayCol} accessible accessibilityLabel={dayAccessibilityLabel(day, target)}>
      <Text style={[s.dayLetter, day.isToday && s.dayLetterToday]}>{day.weekdayShort}</Text>
      <View style={[s.dayCircle, complete && s.dayCircleDone, before && s.dayCircleBefore]}>
        {complete ? (
          <MaterialIcons name="check" size={20} color={C.gold} />
        ) : before ? (
          <Text style={s.dayDash}>–</Text>
        ) : (
          <Text style={s.dayFraction}>{day.progressLabel}</Text>
        )}
      </View>
      <View style={[s.todayDot, !day.isToday && s.todayDotHidden]} />
    </View>
  );
}

export function FuelRhythmModal({ visible, onClose, summary, ready, error, onRetry }: Props) {
  const showData = summary != null && ready;
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <SafeAreaView style={s.container} edges={['top', 'bottom']}>
        <View style={s.topBar}>
          <Pressable
            onPress={onClose}
            style={s.backBtn}
            accessibilityRole="button"
            accessibilityLabel="Close Fuel Rhythm"
            hitSlop={8}
          >
            <MaterialCommunityIcons name="chevron-left" size={30} color={C.goldMid} />
          </Pressable>
          <Text style={s.topTitle}>FUEL RHYTHM</Text>
          <View style={s.backBtn} />
        </View>

        <ScrollView contentContainerStyle={s.scroll} showsVerticalScrollIndicator={false}>
          <View style={s.hero}>
            <MaterialCommunityIcons name="fire" size={36} color={C.goldMid} />
            <Text style={s.heroSub}>Your 7-day meal consistency</Text>
          </View>

          {!showData ? (
            <View style={s.card}>
              {error ? (
                <>
                  <Text style={s.stateTitle}>Couldn&apos;t load your week.</Text>
                  <Text style={s.stateSub}>Check your connection and try again.</Text>
                  <Pressable style={s.retryBtn} onPress={onRetry} accessibilityRole="button">
                    <Text style={s.retryText}>Try Again</Text>
                  </Pressable>
                </>
              ) : (
                <ActivityIndicator color={C.goldMid} />
              )}
            </View>
          ) : (
            <>
              <View style={s.card}>
                <Text style={s.bigValue} accessibilityLabel={`${summary.daysOnTarget} of ${summary.totalDays} days on target`}>
                  {summary.daysOnTarget}
                  <Text style={s.bigTotal}> / {summary.totalDays}</Text>
                </Text>
                <Text style={s.bigLabel}>days on target</Text>
                <View style={s.dayRow}>
                  {summary.days.map((d) => (
                    <DayCell key={d.dateKey} day={d} target={summary.target} />
                  ))}
                </View>
                <Text style={s.footnote}>
                  Same count as your fuel gauge: a meal is 1, a snack is ½.
                  {summary.hasPreAccountDays ? " Days before you joined aren't counted." : ''}
                </Text>
              </View>

              <View style={s.card}>
                <View style={s.cardHeadRow}>
                  <MaterialCommunityIcons name="trending-up" size={16} color={C.goldMid} />
                  <Text style={s.cardHeading}>YOUR RHYTHM INSIGHT</Text>
                </View>
                <Text style={s.insightText}>{summary.feedback}</Text>
              </View>

              <View style={s.card}>
                <View style={s.cardHeadRow}>
                  <MaterialCommunityIcons name="bullseye-arrow" size={16} color={C.goldMid} />
                  <Text style={s.cardHeading}>YOUR TARGET</Text>
                </View>
                <Text style={s.insightText}>{summary.target} meals per day</Text>
              </View>
            </>
          )}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const C = {
  bg: '#0C0B09',
  surface: '#13120F',
  surfaceEl: '#1C1A17',
  borderGold: '#5C4A1A',
  borderSubtle: '#2A2820',
  gold: '#E0C27C',
  goldMid: '#D4A843',
  goldDark: '#B89B5F',
  greenLight: '#27503B',
  offWhite: '#F0EADD',
  textSec: '#9A9080',
  textMuted: '#6B6355',
};

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    paddingVertical: 8,
  },
  backBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  topTitle: { fontSize: 13, fontWeight: '800', color: C.gold, letterSpacing: 2.2 },
  scroll: { paddingHorizontal: 14, paddingBottom: 32 },
  hero: { alignItems: 'center', gap: 6, paddingVertical: 14 },
  heroSub: { fontSize: 13, color: C.textSec },

  card: {
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.borderSubtle,
    borderRadius: 12,
    padding: 16,
    marginBottom: 14,
    alignItems: 'stretch',
  },
  bigValue: { fontSize: 56, fontWeight: '900', color: C.goldMid, textAlign: 'center', lineHeight: 64 },
  bigTotal: { fontSize: 40, fontWeight: '700', color: C.textSec },
  bigLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: C.offWhite,
    textAlign: 'center',
    marginBottom: 18,
  },
  dayRow: { flexDirection: 'row', justifyContent: 'space-between' },
  dayCol: { alignItems: 'center', gap: 6, flex: 1 },
  dayLetter: { fontSize: 12, fontWeight: '800', color: C.textMuted },
  dayLetterToday: { color: C.gold },
  dayCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: C.borderSubtle,
    backgroundColor: C.surfaceEl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayCircleDone: { backgroundColor: C.greenLight, borderColor: C.goldDark, borderWidth: 1.5 },
  dayCircleBefore: { opacity: 0.45 },
  dayFraction: { fontSize: 11, fontWeight: '700', color: C.textSec },
  dayDash: { fontSize: 16, color: C.textMuted },
  todayDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: C.goldMid },
  todayDotHidden: { opacity: 0 },
  footnote: { marginTop: 14, fontSize: 12, lineHeight: 17, color: C.textMuted, textAlign: 'center' },

  cardHeadRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  cardHeading: { fontSize: 12, fontWeight: '800', color: C.gold, letterSpacing: 1.8 },
  insightText: { fontSize: 15, color: C.offWhite, lineHeight: 21 },

  stateTitle: { fontSize: 15, fontWeight: '800', color: C.offWhite, textAlign: 'center' },
  stateSub: { fontSize: 13, color: C.textSec, textAlign: 'center', marginTop: 4 },
  retryBtn: {
    alignSelf: 'center',
    marginTop: 14,
    minHeight: 44,
    paddingHorizontal: 22,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: C.borderGold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryText: { color: C.goldMid, fontWeight: '800', letterSpacing: 1 },
});
