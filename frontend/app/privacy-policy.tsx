import React from 'react';
import { View, Text, StyleSheet, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MvpScreenHeader, MVP_C } from '../src/components/MvpScreenHeader';
import {
  PRIVACY_POLICY_CONTACT,
  PRIVACY_POLICY_INTRO,
  PRIVACY_POLICY_LAST_UPDATED,
  PRIVACY_POLICY_SECTIONS,
} from '../src/data/privacyPolicyContent';

function BulletList({ items }: { items: string[] }) {
  return (
    <View style={s.bulletList}>
      {items.map((item) => (
        <View key={item} style={s.bulletRow}>
          <Text style={s.bulletDot}>•</Text>
          <Text style={s.bulletText}>{item}</Text>
        </View>
      ))}
    </View>
  );
}

export default function PrivacyPolicyScreen() {
  return (
    <SafeAreaView style={s.container} edges={['top']}>
      <MvpScreenHeader title="PRIVACY POLICY" subtitle="Iron Miles" testID="privacy-policy-header" />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={s.scroll}>
        <Text style={s.docTitle}>Privacy Policy</Text>
        <Text style={s.updated}>Last Updated: {PRIVACY_POLICY_LAST_UPDATED}</Text>

        <Text style={s.introTitle}>Iron Miles Privacy Policy</Text>
        <Text style={s.introBody}>{PRIVACY_POLICY_INTRO}</Text>

        {PRIVACY_POLICY_SECTIONS.map((sec) => (
          <View key={sec.number} style={s.block}>
            <Text style={s.blockTitle}>
              {sec.number}. {sec.title}
            </Text>
            {sec.paragraphs?.map((p) => (
              <Text key={p} style={s.blockBody}>
                {p}
              </Text>
            ))}
            {sec.subsections?.map((sub) => (
              <View key={sub.title} style={s.subBlock}>
                <Text style={s.subTitle}>{sub.title}</Text>
                <BulletList items={sub.bullets} />
              </View>
            ))}
            {sec.bullets ? <BulletList items={sec.bullets} /> : null}
            {sec.number === 12 ? (
              <View style={s.contactBlock}>
                <Text style={s.contactLine}>{PRIVACY_POLICY_CONTACT.operator}</Text>
                <Text style={s.contactLine}>{PRIVACY_POLICY_CONTACT.supportLabel}</Text>
                <Text style={s.contactLine}>Email: {PRIVACY_POLICY_CONTACT.email}</Text>
                <Text style={s.contactLine}>Website: {PRIVACY_POLICY_CONTACT.website}</Text>
              </View>
            ) : null}
          </View>
        ))}

        <View style={{ height: 32 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: MVP_C.bg },
  scroll: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 28 },
  docTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: MVP_C.offWhite,
    marginBottom: 6,
  },
  updated: {
    fontSize: 13,
    color: MVP_C.textMuted,
    marginBottom: 20,
    fontStyle: 'italic',
  },
  introTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: MVP_C.gold,
    marginBottom: 10,
  },
  introBody: {
    fontSize: 15,
    color: MVP_C.textSec,
    lineHeight: 23,
    marginBottom: 24,
  },
  block: { marginBottom: 22 },
  blockTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: MVP_C.gold,
    letterSpacing: 0.5,
    marginBottom: 10,
  },
  blockBody: {
    fontSize: 15,
    color: MVP_C.textSec,
    lineHeight: 23,
    marginBottom: 10,
  },
  subBlock: { marginTop: 4, marginBottom: 8 },
  subTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: MVP_C.offWhite,
    marginBottom: 8,
  },
  bulletList: { marginTop: 2, marginBottom: 4 },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 6,
    paddingRight: 4,
  },
  bulletDot: {
    color: MVP_C.goldDark,
    fontSize: 16,
    lineHeight: 22,
    marginRight: 8,
    marginTop: 1,
  },
  bulletText: {
    flex: 1,
    fontSize: 15,
    color: MVP_C.textSec,
    lineHeight: 22,
  },
  contactBlock: {
    marginTop: 8,
    paddingLeft: 4,
    gap: 6,
  },
  contactLine: {
    fontSize: 15,
    color: MVP_C.textSec,
    lineHeight: 22,
  },
});
