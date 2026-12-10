import { describe, expect, it } from 'vitest';

import {
  canUseKind,
  dailyAiLimit,
  getTier,
  hasBasicAccess,
  hasProAccess,
  normalizePlan,
} from '@/lib/entitlements';
import type { UserSession } from '@/types';

const session = (overrides: Partial<UserSession> = {}): UserSession => ({
  id: 'user',
  email: 'a@b.c',
  name: 'Student',
  role: 'user',
  plan: 'none',
  subscriptionStatus: 'none',
  entitlements: [],
  ...overrides,
});

describe('free-app entitlements', () => {
  it('maps every stored plan name to the free experience', () => {
    expect(normalizePlan('monthly')).toBe('basic');
    expect(normalizePlan('trial')).toBe('basic');
    expect(normalizePlan('pro')).toBe('basic');
  });

  it('does not treat a verified Play product as a privileged tier', () => {
    expect(getTier(session())).toBe('basic');
    expect(
      getTier(
        session({
          plan: 'pro',
          subscriptionStatus: 'active',
          entitlements: ['pro'],
          productId: 'studyflow_pro_monthly',
          expiresAt: '2099-01-01T00:00:00.000Z',
        }),
      ),
    ).toBe('basic');
    expect(hasProAccess('pro')).toBe(false);
    expect(hasBasicAccess('basic')).toBe(true);
  });

  it('lets every signed-in experience use Leo, Schedule Maker, and quiz tools', () => {
    expect(canUseKind('basic', 'notes')).toBe(true);
    expect(canUseKind('basic', 'leo')).toBe(true);
    expect(canUseKind('basic', 'schedule')).toBe(true);
    expect(canUseKind('basic', 'flashcards')).toBe(true);
    expect(canUseKind('pro', 'schedule')).toBe(true);
    expect(dailyAiLimit('pro')).toBe(20);
    expect(dailyAiLimit('basic')).toBe(20);
  });
});
