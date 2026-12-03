import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  extractAuthTypeFromUrl,
  isAuthCallbackUrl,
  isPasswordRecoveryUrl,
} from '@/lib/auth-callback';
import {
  formatPasswordResetError,
  isRedirectUrlError,
  isResetRateLimitError,
} from '@/lib/password-reset-errors';
import {
  isPasswordResetUnknownUserError,
  isValidEmail,
  validateEmailAddress,
  validateNewPassword,
} from '@/lib/validation';

describe('forgot password navigation and validation', () => {
  it('keeps a Forgot password link on sign-in that opens recover', () => {
    const source = readFileSync(path.resolve(__dirname, '../app/(auth)/sign-in.tsx'), 'utf8');
    expect(source).toMatch(/Forgot password\?/);
    expect(source).toMatch(/\/\(auth\)\/recover/);
  });

  it('validates recovery emails without revealing whether they exist', () => {
    expect(isValidEmail('student@example.com')).toBe(true);
    expect(validateEmailAddress('not-an-email').ok).toBe(false);
    expect(validateEmailAddress('').error).toMatch(/email/i);
    expect(validateEmailAddress('  you@email.com  ')).toEqual({ ok: true, email: 'you@email.com' });
    expect(isPasswordResetUnknownUserError(new Error('User not found'))).toBe(true);
    expect(isPasswordResetUnknownUserError(new Error('Network request failed'))).toBe(false);

    const recover = readFileSync(path.resolve(__dirname, '../app/(auth)/recover.tsx'), 'utf8');
    expect(recover).toMatch(/resetPassword/);
    expect(recover).toMatch(/spam folder/);
    expect(recover).toMatch(/If an account exists/);
    expect(recover).toMatch(/isPasswordResetUnknownUserError/);
    expect(recover).toMatch(/formatPasswordResetError/);
  });

  it('treats recovery deep links as auth callbacks for the reset screen', () => {
    expect(extractAuthTypeFromUrl('studyflow://reset-password?code=abc&type=recovery')).toBe('recovery');
    expect(isPasswordRecoveryUrl('studyflow://reset-password?code=abc&type=recovery')).toBe(true);
    expect(isPasswordRecoveryUrl('studyflow://reset-password#access_token=tok&type=recovery')).toBe(true);
    expect(isAuthCallbackUrl('studyflow://reset-password?code=abc123')).toBe(true);
    expect(isPasswordRecoveryUrl('studyflow://home')).toBe(false);
    expect(isPasswordRecoveryUrl('studyflow://?code=oauth')).toBe(false);
  });

  it('updates a new password only when length and confirmation match', () => {
    expect(validateNewPassword('short', 'short').ok).toBe(false);
    expect(validateNewPassword('longenough', 'mismatch').error).toMatch(/match/i);
    expect(validateNewPassword('longenough', 'longenough')).toEqual({ ok: true, password: 'longenough' });

    const screen = readFileSync(path.resolve(__dirname, '../app/reset-password.tsx'), 'utf8');
    expect(screen).toMatch(/updatePassword/);
    expect(screen).toMatch(/validateNewPassword/);
    expect(screen).toMatch(/Password updated/);
  });

  it('sends reset emails to the app recovery deep link, not a second Supabase client', () => {
    const auth = readFileSync(path.resolve(__dirname, '../services/auth.ts'), 'utf8');
    expect(auth).toMatch(/resetPasswordForEmail/);
    expect(auth).toMatch(/passwordRecoveryRedirectTo/);
    expect(auth).toMatch(/studyflow:\/\/reset-password/);
    expect(auth).toMatch(/updateUser\(\{ password \}\)/);
    expect(auth).toMatch(/Linking\.createURL\('reset-password'\)/);
    expect(auth).not.toMatch(/createClient\(/);

    expect(isRedirectUrlError(new Error('Redirect URL "studyflow://reset-password" is not allowed'))).toBe(true);
    expect(isResetRateLimitError(new Error('email rate limit exceeded'))).toBe(true);
    expect(formatPasswordResetError(new Error('Redirect URL not allowed'))).toMatch(/recovery link/i);
    expect(formatPasswordResetError(new Error('over_email_send_rate_limit'))).toMatch(/Too many/i);
  });
});
