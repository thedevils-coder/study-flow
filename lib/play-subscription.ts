/**
 * Canonical Pro eligibility for the Android app and Edge Functions.
 * Pro is granted only from a verified Google Play Pro product plus a grantable state.
 * Entitlement names such as `basic`, `premium`, or `pro` are never sufficient on their own.
 */

export const PLAY_PACKAGE_NAME = 'com.prabhjotkaur.studyflow';
export const PLAY_BILLING_PROVIDER = 'google_play';

export const PLAY_PRO_MONTHLY = 'studyflow_pro_monthly';
export const PLAY_PRO_YEARLY = 'studyflow_pro_yearly';

export const PLAY_PRO_PRODUCT_IDS = [PLAY_PRO_MONTHLY, PLAY_PRO_YEARLY] as const;
export type PlayProProductId = (typeof PLAY_PRO_PRODUCT_IDS)[number];

export type PlayMappedState =
  | 'none'
  | 'active'
  | 'ending'
  | 'pending'
  | 'failed'
  | 'cancelled'
  | 'expired'
  | 'refunded';

export const PLAY_GRANTABLE_STATES: readonly PlayMappedState[] = ['active', 'cancelled', 'ending'];

export type PlayEligibilityInput = {
  productId?: string | null;
  state?: string | null;
  expiresAt?: string | null;
};

export function isPlayProProductId(value: string | null | undefined): value is PlayProProductId {
  return value === PLAY_PRO_MONTHLY || value === PLAY_PRO_YEARLY;
}

export function isExpiryStillValid(expiresAt: string | null | undefined, nowMs = Date.now()) {
  if (!expiresAt) return true;
  const ends = new Date(expiresAt);
  return !Number.isNaN(ends.valueOf()) && ends.getTime() > nowMs;
}

export function isGrantablePlayState(state: string | null | undefined): state is PlayMappedState {
  return PLAY_GRANTABLE_STATES.includes(String(state || '') as PlayMappedState);
}

export function isProEligible(input: PlayEligibilityInput, nowMs = Date.now()) {
  if (!isPlayProProductId(input.productId)) return false;
  if (!isGrantablePlayState(input.state)) return false;
  if (input.state === 'cancelled' || input.state === 'ending') {
    return isExpiryStillValid(input.expiresAt, nowMs);
  }
  if (input.expiresAt && !isExpiryStillValid(input.expiresAt, nowMs)) return false;
  return true;
}

export function subscriptionStatusFromPlayState(state: string | null | undefined): PlayMappedState {
  switch (String(state || '').toUpperCase()) {
    case 'SUBSCRIPTION_STATE_ACTIVE':
    case 'SUBSCRIPTION_STATE_IN_GRACE_PERIOD':
      return 'active';
    case 'SUBSCRIPTION_STATE_CANCELED':
      return 'cancelled';
    case 'SUBSCRIPTION_STATE_EXPIRED':
    case 'SUBSCRIPTION_STATE_PENDING_PURCHASE_CANCELED':
      return 'expired';
    case 'SUBSCRIPTION_STATE_PENDING':
      return 'pending';
    case 'SUBSCRIPTION_STATE_ON_HOLD':
    case 'SUBSCRIPTION_STATE_PAUSED':
      return 'failed';
    default:
      return 'failed';
  }
}

export function snapshotFromEligibility(input: PlayEligibilityInput, extras: {
  willRenew?: boolean | null;
  entitlements?: string[] | null;
} = {}) {
  const eligible = isProEligible(input);
  return {
    plan: (eligible ? 'pro' : 'basic') as 'pro' | 'basic',
    subscriptionStatus: (input.state || 'none') as PlayMappedState | 'none',
    trialEndsAt: input.expiresAt ?? null,
    productId: input.productId ?? null,
    willRenew: Boolean(extras.willRenew),
    entitlements: extras.entitlements ?? (isPlayProProductId(input.productId) ? ['pro'] : []),
  };
}
