import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  extractAuthTypeFromUrl,
  isAuthCallbackUrl,
  isPasswordRecoveryUrl,
} from '@/lib/auth-callback';
import { isValidEmail, validateEmailAddress, validateNewPassword } from '@/lib/validation';

describe('forgot password removed from login', () => {
  it('does not show a Forgot password entry point on sign-in', () => {
    const source = readFileSync(path.resolve(__dirname, '../app/(auth)/sign-in.tsx'), 'utf8');
    expect(source).not.toMatch(/Forgot password\?/);
    expect(source).not.toMatch(/\/\(auth\)\/recover/);
    expect(source).toMatch(/Sign in/);
  });

  it('redirects the old recover route to sign-in', () => {
    const recover = readFileSync(path.resolve(__dirname, '../app/(auth)/recover.tsx'), 'utf8');
    expect(recover).toMatch(/Redirect/);
    expect(recover).toMatch(/\/\(auth\)\/sign-in/);
    expect(recover).not.toMatch(/resetPassword/);
    expect(recover).not.toMatch(/Send reset link/);
  });

  it('still accepts inbound recovery deep links on the reset screen', () => {
    expect(extractAuthTypeFromUrl('studyflow://reset-password?code=abc&type=recovery')).toBe('recovery');
    expect(isPasswordRecoveryUrl('studyflow://reset-password?code=abc&type=recovery')).toBe(true);
    expect(isPasswordRecoveryUrl('studyflow://reset-password#access_token=tok&type=recovery')).toBe(true);
    expect(isAuthCallbackUrl('studyflow://reset-password?code=abc123')).toBe(true);
    expect(isPasswordRecoveryUrl('studyflow://home')).toBe(false);

    const screen = readFileSync(path.resolve(__dirname, '../app/reset-password.tsx'), 'utf8');
    expect(screen).toMatch(/updatePassword/);
    expect(screen).toMatch(/validateNewPassword/);
    expect(screen).not.toMatch(/\/\(auth\)\/recover/);
    expect(screen).not.toMatch(/Request a new reset link/);
    expect(validateNewPassword('longenough', 'longenough')).toEqual({ ok: true, password: 'longenough' });
    expect(isValidEmail('student@example.com')).toBe(true);
    expect(validateEmailAddress('not-an-email').ok).toBe(false);

    const terms = readFileSync(path.resolve(__dirname, '../lib/legal-copy.ts'), 'utf8');
    const websiteTerms = readFileSync(path.resolve(__dirname, '../website/terms.html'), 'utf8');
    expect(terms).not.toMatch(/keeping the reset link private/);
    expect(websiteTerms).not.toMatch(/keeping the reset link private/);
  });
});
