import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, Alert, Platform, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialCommunityIcons, MaterialIcons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useAuth } from '../src/context/AuthContext';
import { FREE_FUEL_LOGS_PER_DAY, FREE_WORKOUT_GENERATE_LIMIT } from '../src/lib/premiumGates';
import { hasIronMilesProAccess } from '../src/lib/proAccess';
import {
  isRevenueCatEnabled,
  presentSubscribePaywall,
  restoreIronMilesPurchases,
} from '../src/lib/revenueCat';

const C = {
  bg: '#0C0B09', surface: '#13120F', surfaceEl: '#1C1A17',
  borderGold: '#5C4A1A', borderSubtle: '#2A2820',
  gold: '#E0C27C', goldMid: '#D4A843', goldDark: '#B89B5F', goldDim: '#5C4A1A',
  greenLight: '#27503B',
  white: '#FFFFFF', offWhite: '#F0EADD', textSec: '#9A9080', textMuted: '#6B6355',
};

type SettingsItem = { label: string; icon: string; sub?: string; route?: string };
type SettingsSection = { title: string; items: SettingsItem[] };

const SECTIONS: SettingsSection[] = [
  {
    title: 'ACCOUNT',
    items: [
      { label: 'Driver Profile', icon: 'account-circle', sub: 'Name, truck type, goals', route: '/driver-profile' },
      { label: 'Equipment Setup', icon: 'dumbbell', sub: 'Available gear', route: '/equipment-setup' },
      { label: 'Delete Account', icon: 'account-remove', sub: 'Permanently remove your data', route: '/delete-account' },
    ],
  },
  {
    title: 'NOTIFICATIONS',
    items: [
      { label: 'Workout Reminders', icon: 'bell-outline', sub: 'Dispatch fitness alerts', route: '/settings-workout-reminders' },
      { label: 'Hydration Reminders', icon: 'water', sub: 'Stay fueled on the road', route: '/settings-hydration-reminders' },
      { label: 'Milestone Alerts', icon: 'flag-checkered', sub: 'Iron Miles achievements', route: '/milestone-alerts' },
    ],
  },
  {
    title: 'APP PREFERENCES',
    items: [
      { label: 'Units & Measurement', icon: 'ruler', sub: 'lbs / kg, miles / km', route: '/units-measurement' },
      { label: 'Workout Defaults', icon: 'cog-outline', sub: 'Default duration, style', route: '/workout-defaults' },
      { label: 'Theme', icon: 'palette-outline', sub: 'Dark Asphalt (default)', route: '/theme-settings' },
    ],
  },
  {
    title: 'SUPPORT',
    items: [
      { label: 'Help / Roadside Support', icon: 'lifebuoy', sub: 'FAQ and contact', route: '/help-support' },
      { label: 'Privacy Policy', icon: 'shield-lock-outline', route: '/privacy-policy' },
      { label: 'Terms of Service', icon: 'file-document-outline', route: '/terms-of-service' },
    ],
  },
];

const PRO_BENEFITS = [
  `Unlimited workout generation (free includes ${FREE_WORKOUT_GENERATE_LIMIT})`,
  `Unlimited fuel logging (free includes ${FREE_FUEL_LOGS_PER_DAY} per day)`,
];

export default function SettingsScreen() {
  const router = useRouter();
  const { user, signOut } = useAuth();
  const [restoring, setRestoring] = useState(false);
  const [subscribing, setSubscribing] = useState(false);
  const [proLoading, setProLoading] = useState(true);
  const [isPro, setIsPro] = useState(false);
  const storeBilling = isRevenueCatEnabled();
  const showRestorePurchases = Platform.OS === 'ios' || Platform.OS === 'android';

  const refreshProStatus = useCallback(async () => {
    if (!user?.id || !storeBilling) {
      setIsPro(false);
      setProLoading(false);
      return;
    }
    setProLoading(true);
    try {
      setIsPro(await hasIronMilesProAccess(user.id));
    } finally {
      setProLoading(false);
    }
  }, [storeBilling, user?.id]);

  useFocusEffect(
    useCallback(() => {
      void refreshProStatus();
    }, [refreshProStatus]),
  );

  const handleSubscribe = useCallback(async () => {
    if (subscribing || isPro) return;
    if (!user?.id) {
      Alert.alert('Sign in required', 'Sign in to subscribe to Iron Miles Pro.');
      return;
    }
    if (!storeBilling) {
      Alert.alert(
        'Iron Miles Pro',
        'Subscriptions are available in the Iron Miles app on iPhone and Android.',
      );
      return;
    }
    setSubscribing(true);
    try {
      const outcome = await presentSubscribePaywall(user.id);
      if (outcome === 'active') {
        setIsPro(true);
        Alert.alert('Iron Miles Pro', 'You’re subscribed. Unlimited routes and fuel logging are unlocked.');
        return;
      }
      if (outcome === 'unavailable') {
        Alert.alert(
          'Iron Miles Pro',
          'Subscriptions are not available right now. Check your connection and try again.',
        );
      }
    } finally {
      setSubscribing(false);
    }
  }, [isPro, storeBilling, subscribing, user?.id]);

  const handleRestorePurchases = useCallback(async () => {
    if (restoring) return;
    setRestoring(true);
    try {
      const result = await restoreIronMilesPurchases();
      if (result.restored) setIsPro(true);
      Alert.alert(result.restored ? 'Purchases restored' : 'Restore purchases', result.message);
    } finally {
      setRestoring(false);
    }
  }, [restoring]);

  const handleSignOut = async () => {
    try {
      await signOut();
      router.replace('/auth');
    } catch (error) {
      console.error('Sign out failed:', error);
      Alert.alert('Sign out failed', 'Could not sign out. Check your connection and try again.');
    }
  };

  return (
    <SafeAreaView style={s.container} edges={['top']}>
      {/* Top bar */}
      <View style={s.topBar}>
        <View style={s.topBarLine} />
        <View style={s.topBarContent}>
          <TouchableOpacity testID="settings-back" onPress={() => router.back()} style={s.topBarBtn} activeOpacity={0.7}>
            <MaterialIcons name="arrow-back" size={22} color={C.goldMid} />
          </TouchableOpacity>
          <Text style={s.topBarTitle}>SETTINGS</Text>
          <View style={{ width: 40 }} />
        </View>
        <View style={[s.topBarLine, { opacity: 0.25 }]} />
      </View>

      <ScrollView testID="settings-scroll" showsVerticalScrollIndicator={false} contentContainerStyle={s.scrollContent}>
        <Text style={s.subtitle}>Trucker Controls</Text>

        <View style={s.section}>
          <Text style={s.sectionTitle}>MEMBERSHIP</Text>
          <View style={s.proCard} testID="setting-iron-miles-pro">
            <View style={s.proCardHeader}>
              <MaterialCommunityIcons name="shield-star" size={22} color={C.goldMid} />
              <Text style={s.proTitle}>Iron Miles Pro</Text>
            </View>
            {proLoading ? (
              <ActivityIndicator color={C.goldMid} style={s.proSpinner} />
            ) : isPro ? (
              <Text style={s.proActive}>You’re on Iron Miles Pro.</Text>
            ) : (
              <>
                {PRO_BENEFITS.map((line) => (
                  <View key={line} style={s.proBenefitRow}>
                    <MaterialCommunityIcons name="check" size={14} color={C.goldMid} />
                    <Text style={s.proBenefit}>{line}</Text>
                  </View>
                ))}
                <TouchableOpacity
                  testID="setting-subscribe-pro"
                  style={s.proCta}
                  activeOpacity={0.85}
                  disabled={subscribing}
                  onPress={() => {
                    void handleSubscribe();
                  }}
                >
                  {subscribing ? (
                    <ActivityIndicator color={C.bg} size="small" />
                  ) : (
                    <Text style={s.proCtaText}>Subscribe</Text>
                  )}
                </TouchableOpacity>
              </>
            )}
          </View>
          {showRestorePurchases ? (
            <TouchableOpacity
              testID="setting-restore-purchases"
              style={s.row}
              activeOpacity={0.7}
              disabled={restoring}
              onPress={() => {
                void handleRestorePurchases();
              }}
            >
              <View style={s.rowIconWrap}>
                {restoring ? (
                  <ActivityIndicator size="small" color={C.goldMid} />
                ) : (
                  <MaterialCommunityIcons name="restore" size={20} color={C.goldMid} />
                )}
              </View>
              <View style={s.rowInfo}>
                <Text style={s.rowLabel}>Restore Purchases</Text>
                <Text style={s.rowSub}>Restore Iron Miles Pro from the App Store or Google Play</Text>
              </View>
              <MaterialCommunityIcons name="chevron-right" size={20} color={C.textMuted} />
            </TouchableOpacity>
          ) : null}
        </View>

        {SECTIONS.map((sec, si) => (
          <View key={si} style={s.section}>
            <Text style={s.sectionTitle}>{sec.title}</Text>
            {sec.items.map((item, ii) => (
              <TouchableOpacity
                key={ii}
                testID={`setting-${item.label.toLowerCase().replace(/\s/g, '-')}`}
                style={s.row}
                activeOpacity={0.7}
                onPress={() => {
                  if (item.route) router.push(item.route as never);
                }}
              >
                <View style={s.rowIconWrap}>
                  <MaterialCommunityIcons name={item.icon as any} size={20} color={C.goldMid} />
                </View>
                <View style={s.rowInfo}>
                  <Text style={s.rowLabel}>{item.label}</Text>
                  {item.sub && <Text style={s.rowSub}>{item.sub}</Text>}
                </View>
                <MaterialCommunityIcons name="chevron-right" size={20} color={C.textMuted} />
              </TouchableOpacity>
            ))}
          </View>
        ))}

        {/* Sign Out */}
        <TouchableOpacity testID="sign-out-btn" onPress={handleSignOut} style={s.signOut} activeOpacity={0.7}>
          <MaterialCommunityIcons name="logout" size={18} color="#B04040" />
          <Text style={s.signOutText}>Sign Out</Text>
        </TouchableOpacity>

        <Text style={s.version}>Iron Miles v1.0.0</Text>
        <View style={{ height: 40 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },
  topBar: {},
  topBarLine: { height: 1, backgroundColor: C.goldDim, opacity: 0.5 },
  topBarContent: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 10 },
  topBarBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  topBarTitle: { fontSize: 16, fontWeight: '800', color: C.gold, letterSpacing: 2 },
  scrollContent: { paddingHorizontal: 14, paddingTop: 8 },
  subtitle: { fontSize: 12, color: C.textSec, letterSpacing: 1, textAlign: 'center', marginBottom: 20, fontStyle: 'italic' },

  section: { marginBottom: 20 },
  sectionTitle: { fontSize: 11, fontWeight: '800', color: C.gold, letterSpacing: 3, marginBottom: 10 },
  proCard: {
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.borderGold,
    borderRadius: 6,
    padding: 14,
    marginBottom: 6,
  },
  proCardHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
  proTitle: { fontSize: 16, fontWeight: '800', color: C.gold, letterSpacing: 0.4 },
  proSpinner: { marginVertical: 8 },
  proActive: { fontSize: 13, fontWeight: '600', color: C.offWhite },
  proBenefitRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginBottom: 6 },
  proBenefit: { flex: 1, fontSize: 12, color: C.textSec, lineHeight: 17 },
  proCta: {
    marginTop: 10,
    backgroundColor: C.goldMid,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 42,
  },
  proCtaText: { fontSize: 14, fontWeight: '800', color: C.bg, letterSpacing: 0.6 },
  row: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: C.surface,
    borderWidth: 1, borderColor: C.borderSubtle, borderRadius: 6, padding: 12, marginBottom: 6,
  },
  rowIconWrap: {
    width: 36, height: 36, borderRadius: 18, backgroundColor: C.surfaceEl,
    borderWidth: 1, borderColor: C.borderSubtle, alignItems: 'center', justifyContent: 'center', marginRight: 12,
  },
  rowInfo: { flex: 1 },
  rowLabel: { fontSize: 14, fontWeight: '700', color: C.offWhite },
  rowSub: { fontSize: 11, color: C.textMuted, marginTop: 1 },

  signOut: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 8, paddingVertical: 16, marginTop: 8,
    borderWidth: 1, borderColor: '#3A2020', borderRadius: 6, backgroundColor: '#1A0E0E',
  },
  signOutText: { fontSize: 14, fontWeight: '700', color: '#B04040', letterSpacing: 1 },
  version: { fontSize: 11, color: C.textMuted, textAlign: 'center', marginTop: 16 },
});
