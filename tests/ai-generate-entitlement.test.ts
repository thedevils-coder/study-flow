import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { getTier } from '@/lib/entitlements';
import { isProEligible } from '@/lib/play-subscription';
import type { UserSession } from '@/types';

const session = (overrides: Partial<UserSession> = {}): UserSession => ({
  id: 'user',
  email: 'a@b.c',
  name: 'Student',
  role: 'user',
  plan: 'basic',
  subscriptionStatus: 'none',
  entitlements: [],
  ...overrides,
});

describe('ai-generate Pro eligibility', () => {
  it('uses the same isProEligible helper as the app', () => {
    const source = readFileSync(path.resolve(__dirname, '../supabase/functions/ai-generate/index.ts'), 'utf8');
    expect(source).toMatch(/play-subscription\.ts/);
    expect(source).toMatch(/isProEligible\(/);
    expect(source).not.toMatch(/entitlementIds\.some/);
    expect(source).not.toMatch(/value\.includes\('pro'\)/);
    expect(source).not.toMatch(/'pending'\]\.includes/);
  });

  it('agrees with getTier for grantable and non-grantable Play rows', () => {
    const active = {
      productId: 'studyflow_pro_monthly',
      state: 'active',
      expiresAt: '2099-01-01T00:00:00.000Z',
    };
    expect(isProEligible(active)).toBe(true);
    expect(
      getTier(
        session({
          productId: active.productId,
          subscriptionStatus: 'active',
          expiresAt: active.expiresAt,
        }),
      ),
    ).toBe('pro');

    const pending = {
      productId: 'studyflow_pro_yearly',
      state: 'pending',
      expiresAt: '2099-01-01T00:00:00.000Z',
    };
    expect(isProEligible(pending)).toBe(false);
    expect(
      getTier(
        session({
          productId: pending.productId,
          subscriptionStatus: 'pending',
          expiresAt: pending.expiresAt,
        }),
      ),
    ).toBe('basic');
  });
});
