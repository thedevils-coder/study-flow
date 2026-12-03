import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { router } from 'expo-router';

import { Button } from '@/components/Button';
import { Input } from '@/components/Input';
import { Screen } from '@/components/Screen';
import { ScreenHeader } from '@/components/ScreenHeader';
import { formatPasswordResetError, supabaseErrorCode } from '@/lib/password-reset-errors';
import { isPasswordResetUnknownUserError, validateEmailAddress } from '@/lib/validation';
import { useAuth } from '@/providers/auth-provider';
import { useTheme } from '@/providers/theme-provider';

export default function Recover() {
  const { resetPassword, configured } = useAuth();
  const { colors } = useTheme();
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    const valid = validateEmailAddress(email);
    if (!valid.ok) {
      setError(valid.error);
      return;
    }
    setError('');
    setLoading(true);
    try {
      await resetPassword(valid.email);
      setSent(true);
    } catch (caught) {
      if (isPasswordResetUnknownUserError(caught)) {
        setSent(true);
      } else {
        const details = formatPasswordResetError(caught);
        const code = supabaseErrorCode(caught);
        setError(__DEV__ && code ? `${details} (${code})` : details);
      }
    } finally {
      setLoading(false);
    }
  };

  if (sent) {
    return (
      <Screen>
        <ScreenHeader title="Check your email" back />
        <Text style={[styles.copy, { color: colors.secondaryText }]}>
          If an account exists for that address, we sent a password reset link. Check your inbox and your spam folder.
          Open the link on this Android device to choose a new password.
        </Text>
        <Button label="Back to sign in" onPress={() => router.replace('/(auth)/sign-in')} />
      </Screen>
    );
  }

  return (
    <Screen>
      <ScreenHeader title="Reset password" back />
      <Text style={[styles.copy, { color: colors.secondaryText }]}>
        Enter the email you used to register. We’ll send a reset link if an account exists for that address.
      </Text>
      <Input
        label="Email"
        value={email}
        onChangeText={(value) => {
          setEmail(value);
          if (error) setError('');
        }}
        autoCapitalize="none"
        keyboardType="email-address"
        placeholder="you@email.com"
        error={error}
      />
      <Button label="Send reset link" onPress={() => void submit()} loading={loading} disabled={!configured} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  copy: { fontSize: 15, lineHeight: 22, marginBottom: 16 },
});
