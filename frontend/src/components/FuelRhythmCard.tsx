import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';

type Props = {
  /** Days on target in the rolling window, or null while unavailable (loading / error). */
  daysOnTarget: number | null;
  totalDays?: number;
  onPress: () => void;
};

/** Compact, visually secondary entry row for Fuel Rhythm (sits under Today's Fuel). */
function FuelRhythmCardBase({ daysOnTarget, totalDays = 7, onPress }: Props) {
  const value = daysOnTarget == null ? '–' : String(daysOnTarget);
  return (
    <Pressable
      testID="fuel-rhythm-card"
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={
        daysOnTarget == null
          ? 'Fuel Rhythm. Your 7-day meal consistency.'
          : `Fuel Rhythm. ${daysOnTarget} of ${totalDays} days on target. Your 7-day meal consistency.`
      }
      style={({ pressed }) => [s.card, pressed && s.cardPressed]}
    >
      <MaterialCommunityIcons name="fire" size={22} color={C.goldMid} />
      <View style={s.textWrap}>
        <Text style={s.title}>FUEL RHYTHM</Text>
        <Text style={s.subtitle}>Your 7-day meal consistency</Text>
      </View>
      <Text style={s.value}>
        {value}
        <Text style={s.valueTotal}> / {totalDays}</Text>
        <Text style={s.valueUnit}> days</Text>
      </Text>
      <MaterialCommunityIcons name="chevron-right" size={22} color={C.goldMid} />
    </Pressable>
  );
}

export const FuelRhythmCard = React.memo(FuelRhythmCardBase);

const C = {
  surface: '#13120F',
  borderSubtle: '#2A2820',
  gold: '#E0C27C',
  goldMid: '#D4A843',
  textSec: '#9A9080',
  textMuted: '#6B6355',
};

const s = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 60,
    marginHorizontal: 14,
    marginBottom: 18,
    paddingVertical: 12,
    paddingHorizontal: 14,
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.borderSubtle,
    borderRadius: 12,
  },
  cardPressed: { opacity: 0.85 },
  textWrap: { flex: 1 },
  title: { fontSize: 12, fontWeight: '800', color: C.gold, letterSpacing: 2 },
  subtitle: { fontSize: 12, color: C.textSec, marginTop: 2 },
  value: { fontSize: 18, fontWeight: '800', color: C.goldMid },
  valueTotal: { fontSize: 14, fontWeight: '700', color: C.textSec },
  valueUnit: { fontSize: 12, fontWeight: '600', color: C.textMuted },
});
