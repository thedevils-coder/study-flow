import { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';

import { Button } from '@/components/Button';
import { Input } from '@/components/Input';
import { Screen } from '@/components/Screen';
import { ScreenHeader } from '@/components/ScreenHeader';
import { userFacingError } from '@/lib/errors';
import { validateNewPassword } from '@/lib/validation';
import { useAuth } from '@/providers/auth-provider';
import { useTheme } from '@/providers/theme-provider';

export default function ResetPassword() {
  const { session, ready, configured, passwordRecovery, updatePassword, signOut } = useAuth();
  const { colors } = useTheme();
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  const submit = async () => {
    const valid = validateNewPassword(password, confirmation);
    if (!valid.ok) {
      setError(valid.error);
      return;
    }
    setError('');
    setLoading(true);
    try {
      await updatePassword(valid.password);
      setDone(true);
      await signOut();
    } catch (caught) {
      setError(userFacingError(caught, 'Unable to update your password. Sign in again or contact support if you cannot access the account.'));
    } finally {
      setLoading(false);
    }
  };

  if (!ready) {
    return (
      <Screen>
        <View style={styles.center}>
          <ActivityIndicator color={colors.accent} />
        </View>
      </Screen>
    );
  }

  if (done) {
    return (
      <Screen>
        <ScreenHeader title="Password updated" />
        <Text style={[styles.copy, { color: colors.secondaryText }]}>
          Your password has been changed. Sign in with your email and new password to continue.
        </Text>
        <Button label="Back to sign in" onPress={() => router.replace('/(auth)/sign-in')} />
      </Screen>
    );
  }

  if (!configured) {
    return (
      <Screen>
        <ScreenHeader title="Reset password" back />
        <Text style={[styles.copy, { color: colors.warning }]}>
          Supabase is not configured on this device, so the password cannot be updated here.
        </Text>
        <Button label="Back to sign in" onPress={() => router.replace('/(auth)/sign-in')} />
      </Screen>
    );
  }

  if (!session || !passwordRecovery) {
    return (
      <Screen>
        <ScreenHeader title="Reset link expired" back />
        <Text style={[styles.copy, { color: colors.secondaryText }]}>
          This reset link is missing or no longer valid. Sign in with your email and password, or contact support if you cannot access the account.
        </Text>
        <Button label="Back to sign in" onPress={() => router.replace('/(auth)/sign-in')} />
      </Screen>
    );
  }

  return (
    <Screen>
      <ScreenHeader title="Choose a new password" />
      <Text style={[styles.copy, { color: colors.secondaryText }]}>
        Enter a new password for {session.email || 'your account'}. Use at least 8 characters, then confirm it.
      </Text>
      <Input
        label="New password"
        value={password}
        onChangeText={(value) => {
          setPassword(value);
          if (error) setError('');
        }}
        secureTextEntry
        placeholder="New password"
      />
      <Input
        label="Confirm password"
        value={confirmation}
        onChangeText={(value) => {
          setConfirmation(value);
          if (error) setError('');
        }}
        secureTextEntry
        placeholder="Confirm password"
        error={error}
      />
      <Button label="Update password" onPress={() => void submit()} loading={loading} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  copy: { fontSize: 15, lineHeight: 22, marginBottom: 16 },
  center: { flex: 1, minHeight: 180, alignItems: 'center', justifyContent: 'center' },
});
