import { useLocalSearchParams } from 'expo-router';
import { Linking, Pressable, StyleSheet, Text } from 'react-native';

import { Screen } from '@/components/Screen';
import { ScreenHeader } from '@/components/ScreenHeader';
import { BRAND } from '@/constants/brand';
import {
  PRIVACY_LAST_UPDATED,
  PRIVACY_SECTIONS,
  SUPPORT_SECTIONS,
  TERMS_LAST_UPDATED,
  TERMS_SECTIONS,
  type LegalSection,
} from '@/lib/legal-copy';
import { supportMailto } from '@/lib/support';
import { useTheme } from '@/providers/theme-provider';

const docs: Record<
  string,
  { title: string; updated?: string; sections: LegalSection[] }
> = {
  privacy: {
    title: 'Privacy Policy',
    updated: PRIVACY_LAST_UPDATED,
    sections: PRIVACY_SECTIONS,
  },
  terms: {
    title: 'Terms & Conditions',
    updated: TERMS_LAST_UPDATED,
    sections: TERMS_SECTIONS,
  },
  subscription: {
    title: 'Subscription terms',
    sections: [
      {
        heading: 'Plans',
        body: 'Basic is free forever (₹0) with 20 AI generations per day, Leo, and ads. Pro is ₹299/month or ₹2,500/year with 80 AI generations per day and no ads. Prices shown here are display defaults; Google Play’s listing is authoritative.',
      },
      {
        heading: 'Manage Pro',
        body: 'Cancel, change, or restore Pro in Google Play. Restoring purchases uses the store account on this device.',
      },
      {
        heading: 'Support',
        body: `Questions about billing: ${BRAND.supportEmail}. We never ask for card CVV, UPI PIN, or your Play password.`,
      },
    ],
  },
  support: {
    title: 'Support',
    sections: SUPPORT_SECTIONS,
  },
};

export default function Legal() {
  const { doc } = useLocalSearchParams<{ doc?: string }>();
  const { colors } = useTheme();
  const selected = docs[doc || 'privacy'] ?? docs.privacy;

  return (
    <Screen>
      <ScreenHeader title={selected.title} back />
      {selected.updated ? (
        <Text style={[styles.updated, { color: colors.mutedText }]}>Last updated {selected.updated}</Text>
      ) : null}
      {selected.sections.map((section) => (
        <Text key={section.heading} style={[styles.body, { color: colors.text }]}>
          <Text style={[styles.heading, { color: colors.text }]}>{section.heading}{'\n'}</Text>
          {section.body}
        </Text>
      ))}
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={`Email ${BRAND.supportEmail}`}
        onPress={() => void Linking.openURL(supportMailto())}
        style={styles.email}
      >
        <Text style={[styles.link, { color: colors.accent }]}>{BRAND.supportEmail}</Text>
      </Pressable>
    </Screen>
  );
}

const styles = StyleSheet.create({
  updated: { fontSize: 13, marginBottom: 16 },
  heading: { fontSize: 17, fontWeight: '800', lineHeight: 24 },
  body: { fontSize: 16, lineHeight: 24, marginBottom: 18 },
  email: { minHeight: 44, justifyContent: 'center', marginBottom: 24 },
  link: { fontWeight: '800', fontSize: 16 },
});
