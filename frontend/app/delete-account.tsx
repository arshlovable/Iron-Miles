import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { MvpScreenHeader, MVP_C } from '../src/components/MvpScreenHeader';
import { useAuth } from '../src/context/AuthContext';

const DATA_REMOVED = [
  'Driver profile, goals, and equipment preferences',
  'Generated and saved workouts',
  'Workout session history and Iron Miles earned',
  'Fuel / meal log entries',
];

export default function DeleteAccountScreen() {
  const router = useRouter();
  const { deleteAccount } = useAuth();
  const [deleting, setDeleting] = useState(false);

  const runDelete = useCallback(async () => {
    setDeleting(true);
    const result = await deleteAccount();
    setDeleting(false);

    if (!result.success) {
      Alert.alert('Delete account failed', result.message);
      return;
    }

    router.replace('/auth');
  }, [deleteAccount, router]);

  const confirmDelete = useCallback(() => {
    Alert.alert(
      'Delete account permanently?',
      'This immediately and permanently deletes your Iron Miles account and all associated data. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete Permanently', style: 'destructive', onPress: runDelete },
      ],
    );
  }, [runDelete]);

  return (
    <SafeAreaView style={s.container} edges={['top']}>
      <MvpScreenHeader
        title="DELETE ACCOUNT"
        subtitle="Permanent action"
        testID="delete-account-header"
        testIDBack="delete-account-back"
      />
      <ScrollView contentContainerStyle={s.scroll} showsVerticalScrollIndicator={false}>
        <View style={s.warnBadge}>
          <MaterialCommunityIcons name="alert-octagon-outline" size={22} color="#D45050" />
        </View>

        <Text style={s.heading}>This cannot be undone</Text>
        <Text style={s.body}>
          Deleting your Iron Miles account permanently removes your account and all of the
          following data from our systems:
        </Text>

        <View style={s.list}>
          {DATA_REMOVED.map((item) => (
            <View key={item} style={s.listRow}>
              <MaterialCommunityIcons name="close-circle-outline" size={16} color="#D45050" style={s.listIcon} />
              <Text style={s.listText}>{item}</Text>
            </View>
          ))}
        </View>

        <View style={s.noteBox}>
          <Text style={s.noteTitle}>Subscriptions are not canceled automatically</Text>
          <Text style={s.noteBody}>
            If you have an active Iron Miles Pro subscription through Google Play, deleting your
            account does not cancel it. Cancel it separately in the Google Play Store under
            Payments &amp; subscriptions, or you may continue to be billed.
          </Text>
        </View>

        <TouchableOpacity
          testID="delete-account-confirm"
          onPress={confirmDelete}
          disabled={deleting}
          style={[s.deleteBtn, deleting && s.deleteBtnDisabled]}
          activeOpacity={0.8}
        >
          {deleting ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <>
              <MaterialCommunityIcons name="delete-forever-outline" size={18} color="#FFFFFF" />
              <Text style={s.deleteBtnText}>DELETE MY ACCOUNT</Text>
            </>
          )}
        </TouchableOpacity>

        <TouchableOpacity
          testID="delete-account-cancel"
          onPress={() => router.back()}
          disabled={deleting}
          style={s.cancelBtn}
          activeOpacity={0.7}
        >
          <Text style={s.cancelBtnText}>Cancel</Text>
        </TouchableOpacity>

        <View style={{ height: 32 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: MVP_C.bg },
  scroll: { paddingHorizontal: 20, paddingTop: 20, paddingBottom: 24 },
  warnBadge: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#1A0E0E',
    borderWidth: 1,
    borderColor: '#3A2020',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    marginBottom: 16,
  },
  heading: {
    fontSize: 18,
    fontWeight: '800',
    color: MVP_C.offWhite,
    textAlign: 'center',
    marginBottom: 10,
  },
  body: {
    fontSize: 14,
    color: MVP_C.textSec,
    lineHeight: 21,
    textAlign: 'center',
    marginBottom: 18,
  },
  list: {
    backgroundColor: MVP_C.surface,
    borderWidth: 1,
    borderColor: MVP_C.borderSubtle,
    borderRadius: 8,
    padding: 14,
    marginBottom: 18,
  },
  listRow: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 10 },
  listIcon: { marginRight: 8, marginTop: 2 },
  listText: { flex: 1, fontSize: 13, color: MVP_C.offWhite, lineHeight: 19 },
  noteBox: {
    backgroundColor: '#1A0E0E',
    borderWidth: 1,
    borderColor: '#3A2020',
    borderRadius: 8,
    padding: 14,
    marginBottom: 24,
  },
  noteTitle: { fontSize: 13, fontWeight: '800', color: '#D45050', marginBottom: 6 },
  noteBody: { fontSize: 12.5, color: MVP_C.textSec, lineHeight: 18 },
  deleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 16,
    borderRadius: 8,
    backgroundColor: '#B04040',
    marginBottom: 12,
  },
  deleteBtnDisabled: { opacity: 0.6 },
  deleteBtnText: { fontSize: 14, fontWeight: '800', color: '#FFFFFF', letterSpacing: 1 },
  cancelBtn: { paddingVertical: 12, alignItems: 'center', justifyContent: 'center' },
  cancelBtnText: { fontSize: 13, fontWeight: '700', color: MVP_C.textSec },
});
