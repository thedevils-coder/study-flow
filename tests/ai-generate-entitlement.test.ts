import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { canUseKind, dailyAiLimit, getTier } from '@/lib/entitlements';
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

describe('ai-generate free-app quota', () => {
  it('does not gate tools on Play Billing eligibility or HTTP 402', () => {
    const source = readFileSync(path.resolve(__dirname, '../supabase/functions/ai-generate/index.ts'), 'utf8');
    expect(source).not.toMatch(/isProEligible/);
    expect(source).not.toMatch(/payment_required/);
    expect(source).not.toMatch(/402/);
    expect(source).toMatch(/dailyAiLimitForPlan\(\)/);
    expect(source).toMatch(/reserve_ai_generation_slot/);
  });

  it('keeps former Pro Play rows on the same 20/day free quota', () => {
    expect(canUseKind('basic', 'schedule')).toBe(true);
    expect(dailyAiLimit('pro')).toBe(20);
    expect(
      getTier(
        session({
          productId: 'studyflow_pro_monthly',
          subscriptionStatus: 'active',
          expiresAt: '2099-01-01T00:00:00.000Z',
        }),
      ),
    ).toBe('basic');
  });
});
