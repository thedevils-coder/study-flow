import { router } from 'expo-router';
import { Alert, Linking, StyleSheet, Text, View } from 'react-native';

import { Card } from '@/components/Card';
import { ListRow } from '@/components/ListRow';
import { ProfileAvatar } from '@/components/ProfileAvatar';
import { Screen, TAB_SCREEN_EDGES } from '@/components/Screen';
import { BRAND } from '@/constants/brand';
import { displayPlanLabel } from '@/lib/entitlements';
import { supportMailto } from '@/lib/support';
import { useAuth } from '@/providers/auth-provider';
import { useStudy } from '@/providers/study-provider';
import { useTheme } from '@/providers/theme-provider';
import { inviteFriends } from '@/services/sharing';

export default function Profile() {
  const { session, signOut, tier } = useAuth();
  const { progress } = useStudy();
  const { colors } = useTheme();

  return (
    <Screen edges={TAB_SCREEN_EDGES}>
      <Text style={[styles.title, { color: colors.text }]}>Profile</Text>
      <Card style={styles.person}>
        <ProfileAvatar uri={session?.avatarUrl} size={64} />
        <View style={{ flex: 1 }}>
          <Text style={[styles.name, { color: colors.text }]}>{session?.name}</Text>
          <Text style={{ color: colors.secondaryText }}>{session?.email}</Text>
        </View>
      </Card>

      <View style={[styles.streak, { backgroundColor: colors.accent }]}>
        <Text style={styles.streakText}>
          Current streak · {progress.currentStreak} {progress.currentStreak === 1 ? 'day' : 'days'}
        </Text>
        <Text style={styles.longestText}>
          Longest streak · {progress.longestStreak} {progress.longestStreak === 1 ? 'day' : 'days'}
        </Text>
      </View>

      <Card padded={false}>
        <View style={{ paddingHorizontal: 16 }}>
          <ListRow icon="locate-outline" label="Goals" onPress={() => router.push('/goals')} />
          <ListRow icon="trophy-outline" label="Achievements" onPress={() => router.push('/achievements')} />
          <ListRow icon="bar-chart-outline" label="Progress" onPress={() => router.push('/(tabs)/progress')} />
          <ListRow icon="sparkles-outline" label="AI Meter" onPress={() => router.push('/ai-meter')} />
          <ListRow icon="chatbubble-ellipses-outline" label="Leo" onPress={() => router.push('/leo')} />
          <ListRow
            icon="card-outline"
            label="Subscription"
            value={displayPlanLabel(tier)}
            onPress={() => router.push('/subscription')}
          />
          <ListRow icon="people-outline" label="Invite friends" onPress={() => void inviteFriends()} />
          <ListRow icon="lock-closed-outline" label="Privacy Policy" onPress={() => router.push({ pathname: '/legal', params: { doc: 'privacy' } })} />
          <ListRow icon="document-text-outline" label="Terms & Conditions" onPress={() => router.push({ pathname: '/legal', params: { doc: 'terms' } })} />
          <ListRow
            icon="help-circle-outline"
            label="Support"
            value={BRAND.supportEmail}
            onPress={() => void Linking.openURL(supportMailto())}
          />
          <ListRow icon="settings-outline" label="Settings" onPress={() => router.push('/settings')} />
          {session?.role === 'admin' ? (
            <ListRow icon="shield-checkmark-outline" label="Admin" onPress={() => router.push('/admin')} />
          ) : null}
          <ListRow
            icon="log-out-outline"
            label="Sign out"
            danger
            onPress={() => {
              Alert.alert('Sign out', 'Sign out of Study Flow?', [
                { text: 'Cancel', style: 'cancel' },
                {
                  text: 'Sign out',
                  style: 'destructive',
                  onPress: async () => {
                    await signOut();
                    router.replace('/');
                  },
                },
              ]);
            }}
          />
        </View>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 30, fontWeight: '800', marginBottom: 16 },
  person: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  name: { fontSize: 19, fontWeight: '900' },
  streak: { borderRadius: 16, padding: 18, marginBottom: 14 },
  streakText: { color: 'white', fontWeight: '800' },
  longestText: { color: 'rgba(255,255,255,0.85)', fontWeight: '700', marginTop: 6 },
});
