import {
  getDailyAiLimit,
  getPlanConfig,
  isProUser,
  PLAN_CONFIG,
  PRO_ONLY_AI_KINDS,
  shouldShowAds,
} from '@/lib/plans';
import { isProEligible, type PlayEligibilityInput } from '@/lib/play-subscription';
import { isPaidProductId } from '@/lib/products';
import type { Plan, SubscriptionStatus, SubscriptionTier, UserSession } from '@/types';

export { PRODUCT_IDS } from '@/lib/products';
export { getDailyAiLimit, getPlanConfig, isBasicUser, isProUser, shouldShowAds } from '@/lib/plans';

export const ENTITLEMENT_BASIC = 'basic';
export const ENTITLEMENT_PRO = 'pro';
export const ENTITLEMENT_LEGACY_PREMIUM = 'premium';

export function normalizePlan(plan: string | null | undefined): Plan {
  const value = String(plan ?? '').trim().toLowerCase();
  if (value === 'pro') return 'pro';
  return 'basic';
}

/**
 * Pro is granted only from a verified Play Pro product plus a grantable state.
 * Entitlement names such as `basic`, `premium`, or `pro` are never enough on their own.
 */
export function planFromVerifiedPurchase(input: PlayEligibilityInput): Plan {
  return isProEligible(input) ? 'pro' : 'basic';
}

export function getTier(session: UserSession | null | undefined): SubscriptionTier {
  if (!session) return 'basic';
  return isProEligible({
    productId: session.productId,
    state: session.subscriptionStatus,
    expiresAt: session.expiresAt ?? session.trialEndsAt,
  })
    ? 'pro'
    : 'basic';
}

export function hasBasicAccess(tier: SubscriptionTier) {
  return tier === 'basic' || tier === 'pro';
}

export function hasProAccess(tier: SubscriptionTier) {
  return isProUser(tier);
}

export function canUseKind(
  tier: SubscriptionTier,
  kind: 'notes' | 'summary' | 'flashcards' | 'quiz' | 'explain' | 'leo' | 'schedule' | 'other',
) {
  if (!hasBasicAccess(tier)) return false;
  if ((PRO_ONLY_AI_KINDS as readonly string[]).includes(kind)) {
    return hasProAccess(tier);
  }
  return true;
}

export function dailyAiLimit(tier: SubscriptionTier) {
  return getDailyAiLimit(tier);
}

export function displayPlanLabel(tier: SubscriptionTier) {
  return getPlanConfig(tier).id === 'pro' ? 'Pro' : 'Basic';
}

export function adsEnabledFor(session: UserSession | null | undefined, tier: SubscriptionTier) {
  return shouldShowAds(session, tier);
}

export function planPriceCopy() {
  return {
    basic: PLAN_CONFIG.basic.price,
    proMonthly: PLAN_CONFIG.pro.monthlyPrice,
    proYearly: PLAN_CONFIG.pro.yearlyPrice,
  };
}

export function isSoldProductId(productId: string | null | undefined) {
  return isPaidProductId(productId);
}

export type { SubscriptionStatus };
