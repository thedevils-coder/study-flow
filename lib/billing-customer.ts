import { ENTITLEMENT_BASIC, ENTITLEMENT_LEGACY_PREMIUM, ENTITLEMENT_PRO, planFromVerifiedPurchase } from '@/lib/entitlements';
import { isPaidProductId } from '@/lib/products';
import type { Plan, SubscriptionStatus, UserSession } from '@/types';

export type SubscriptionSnapshot = Pick<
  UserSession,
  'plan' | 'subscriptionStatus' | 'trialEndsAt' | 'productId' | 'willRenew' | 'entitlements'
>;

export type StoreEntitlement = {
  identifier?: string;
  productIdentifier: string;
  willRenew: boolean;
  expirationDate?: string | null;
};

export type StoreCustomerInfo = {
  entitlements: {
    active: Record<string, StoreEntitlement>;
  };
};

export const emptySubscriptionSnapshot = (): SubscriptionSnapshot => ({
  plan: 'none',
  subscriptionStatus: 'none',
  entitlements: [],
});

export function subscriptionFromCustomerInfo(
  info: StoreCustomerInfo,
  paidEntitlementId = ENTITLEMENT_BASIC,
): SubscriptionSnapshot {
  const active = info.entitlements.active;
  const records = Object.values(active);
  if (!records.length) return emptySubscriptionSnapshot();

  const paid = records.find((item) => isPaidProductId(item.productIdentifier));
  const entitlement =
    paid ??
    active[ENTITLEMENT_PRO] ??
    active[ENTITLEMENT_BASIC] ??
    active[ENTITLEMENT_LEGACY_PREMIUM] ??
    active[paidEntitlementId] ??
    records[0];
  const productId = paid?.productIdentifier ?? entitlement.productIdentifier;
  const plan: Plan = planFromVerifiedPurchase({
    entitlements: Object.keys(active),
    productId,
  });

  let status: SubscriptionStatus = 'active';
  if (!entitlement.willRenew) status = 'cancelled';

  return {
    plan,
    subscriptionStatus: status,
    trialEndsAt: entitlement.expirationDate,
    productId,
    willRenew: entitlement.willRenew,
    entitlements: Object.keys(active),
  };
}
