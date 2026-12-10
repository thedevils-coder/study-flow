import { describe, expect, it } from 'vitest';

import { DAILY_AI_LIMIT, PLAN_CONFIG, getDailyAiLimit, shouldShowAds } from '@/lib/plans';
import { canUseKind, dailyAiLimit, getTier } from '@/lib/entitlements';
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

describe('free-app plan configuration', () => {
  it('gives every signed-in user 20 daily AI generations, ads, and every study tool', () => {
    expect(DAILY_AI_LIMIT).toBe(20);
    expect(PLAN_CONFIG.basic.price).toBe(0);
    expect(getDailyAiLimit('basic')).toBe(20);
    expect(getDailyAiLimit('pro')).toBe(20);
    expect(dailyAiLimit('pro')).toBe(20);
    expect(canUseKind('basic', 'leo')).toBe(true);
    expect(canUseKind('basic', 'notes')).toBe(true);
    expect(canUseKind('basic', 'schedule')).toBe(true);
    expect(canUseKind('basic', 'flashcards')).toBe(true);
    expect(canUseKind('basic', 'quiz')).toBe(true);
    expect(shouldShowAds(session(), 'basic')).toBe(true);
    expect(
      shouldShowAds(
        session({
          plan: 'pro',
          subscriptionStatus: 'active',
          entitlements: ['pro'],
          productId: 'studyflow_pro_monthly',
          expiresAt: '2099-01-01T00:00:00.000Z',
        }),
        'pro',
      ),
    ).toBe(true);
    expect(shouldShowAds(null, 'basic')).toBe(false);
    expect(getTier(session())).toBe('basic');
  });

  it('does not grant extra generations to former Pro product IDs', () => {
    expect(
      getTier(
        session({
          plan: 'pro',
          subscriptionStatus: 'active',
          productId: 'studyflow_pro_yearly',
          expiresAt: '2099-01-01T00:00:00.000Z',
        }),
      ),
    ).toBe('basic');
    expect(dailyAiLimit('pro')).toBe(dailyAiLimit('basic'));
  });
});
