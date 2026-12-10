import { getDailyAiLimit, shouldShowAds } from '@/lib/plans';
import type { Plan, SubscriptionStatus, SubscriptionTier, UserSession } from '@/types';

export { PRODUCT_IDS } from '@/lib/products';
export { DAILY_AI_LIMIT, getDailyAiLimit, getPlanConfig, isBasicUser, isProUser, shouldShowAds } from '@/lib/plans';

export const ENTITLEMENT_BASIC = 'basic';
export const ENTITLEMENT_PRO = 'pro';
export const ENTITLEMENT_LEGACY_PREMIUM = 'premium';

export function normalizePlan(_plan: string | null | undefined): Plan {
  return 'basic';
}

export function planFromVerifiedPurchase(_input?: unknown): Plan {
  return 'basic';
}

export function getTier(_session?: UserSession | null): SubscriptionTier {
  return 'basic';
}

export function hasBasicAccess(_tier?: SubscriptionTier) {
  return true;
}

export function hasProAccess(_tier?: SubscriptionTier) {
  return false;
}

export function canUseKind(
  _tier: SubscriptionTier | null | undefined,
  _kind: 'notes' | 'summary' | 'flashcards' | 'quiz' | 'explain' | 'leo' | 'schedule' | 'other',
) {
  return true;
}

export function dailyAiLimit(_tier?: SubscriptionTier) {
  return getDailyAiLimit();
}

export function displayPlanLabel(_tier?: SubscriptionTier) {
  return 'Free';
}

export function adsEnabledFor(session: UserSession | null | undefined, _tier?: SubscriptionTier) {
  return shouldShowAds(session);
}

export function planPriceCopy() {
  return {
    basic: PLAN_CONFIG_PRICE,
    proMonthly: 0,
    proYearly: 0,
  };
}

const PLAN_CONFIG_PRICE = 0;

export function isSoldProductId(_productId: string | null | undefined) {
  return false;
}

export type { SubscriptionStatus };
