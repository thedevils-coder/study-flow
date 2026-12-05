import { isProEligible } from '@/lib/play-subscription';
import type { UserSession } from '@/types';

export type SubscriptionSnapshot = Pick<
  UserSession,
  'plan' | 'subscriptionStatus' | 'trialEndsAt' | 'productId' | 'willRenew' | 'entitlements' | 'expiresAt'
>;

export const emptySubscriptionSnapshot = (): SubscriptionSnapshot => ({
  plan: 'basic',
  subscriptionStatus: 'none',
  entitlements: [],
});

export function snapshotFromSession(session: UserSession): SubscriptionSnapshot {
  return {
    plan: isProEligible({
      productId: session.productId,
      state: session.subscriptionStatus,
      expiresAt: session.expiresAt ?? session.trialEndsAt,
    })
      ? 'pro'
      : 'basic',
    subscriptionStatus: session.subscriptionStatus,
    trialEndsAt: session.expiresAt ?? session.trialEndsAt,
    expiresAt: session.expiresAt ?? session.trialEndsAt,
    productId: session.productId,
    willRenew: session.willRenew,
    entitlements: session.entitlements,
  };
}
