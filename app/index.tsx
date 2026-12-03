import { Redirect } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';

import { useAuth } from '@/providers/auth-provider';
import { useTheme } from '@/providers/theme-provider';

export default function Index() {
  const { session, ready, passwordRecovery } = useAuth();
  const { colors } = useTheme();

  if (!ready) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.background }}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  if (passwordRecovery) {
    return <Redirect href="/reset-password" />;
  }

  return <Redirect href={session ? '/(tabs)' : '/(auth)/welcome'} />;
}
