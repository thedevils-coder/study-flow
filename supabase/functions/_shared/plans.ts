export const DAILY_AI_LIMIT = 20;

export const PLAN_CONFIG = {
  basic: {
    id: 'basic' as const,
    price: 0,
    aiGenerationsPerDay: DAILY_AI_LIMIT,
    adsEnabled: true,
  },
  pro: {
    id: 'pro' as const,
    monthlyPrice: 0,
    yearlyPrice: 0,
    aiGenerationsPerDay: DAILY_AI_LIMIT,
    adsEnabled: true,
  },
} as const;

export type ServerPlanId = 'basic' | 'pro';

export const PRO_ONLY_AI_KINDS = new Set<string>();

export function dailyAiLimitForPlan(_plan?: ServerPlanId) {
  return DAILY_AI_LIMIT;
}

export function aiLimitReachedMessage(_plan?: ServerPlanId) {
  return `You have reached today’s ${DAILY_AI_LIMIT} AI generations. Try again after the daily reset at UTC midnight.`;
}
