import type { Plan, SubscriptionTier, UserSession } from '@/types';

export const PLAN_IDS = {
  basic: 'basic',
  pro: 'pro',
} as const;

export const DAILY_AI_LIMIT = 20;

export const PLAN_CONFIG = {
  basic: {
    id: PLAN_IDS.basic,
    price: 0,
    monthlyPrice: 0,
    yearlyPrice: 0,
    aiGenerationsPerDay: DAILY_AI_LIMIT,
    adsEnabled: true,
  },
  pro: {
    id: PLAN_IDS.pro,
    monthlyPrice: 0,
    yearlyPrice: 0,
    aiGenerationsPerDay: DAILY_AI_LIMIT,
    adsEnabled: true,
  },
} as const;

export const PRO_ONLY_AI_KINDS = [] as const;

export function getPlanConfig(_tier?: SubscriptionTier) {
  return PLAN_CONFIG.basic;
}

export function isProUser(_tier?: SubscriptionTier) {
  return false;
}

export function isBasicUser(_tier?: SubscriptionTier) {
  return true;
}

export function shouldShowAds(session: UserSession | null | undefined, _tier?: SubscriptionTier) {
  return Boolean(session);
}

export function getDailyAiLimit(_tier?: SubscriptionTier) {
  return DAILY_AI_LIMIT;
}

export function normalizeStoredPlan(_plan: string | null | undefined): Plan {
  return 'basic';
}

export function aiLimitReachedMessage(_tier?: SubscriptionTier) {
  return `You have reached today’s ${DAILY_AI_LIMIT} AI generations. Try again after the daily reset at UTC midnight.`;
}
