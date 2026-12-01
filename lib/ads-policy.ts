export const AD_INTERSTITIAL_COOLDOWN_MS = 3 * 60 * 1000;

export type InterstitialGateInput = {
  adsEnabled: boolean;
  now: number;
  lastShownAt: number;
  cooldownMs?: number;
  eventKey: string;
  seenEventKeys: ReadonlySet<string>;
};

export function canShowInterstitial(input: InterstitialGateInput) {
  if (!input.adsEnabled) return false;
  if (!input.eventKey) return false;
  if (input.seenEventKeys.has(input.eventKey)) return false;
  const cooldown = input.cooldownMs ?? AD_INTERSTITIAL_COOLDOWN_MS;
  if (input.lastShownAt > 0 && input.now - input.lastShownAt < cooldown) return false;
  return true;
}

export function isTaskNewlyCompleted(previousCompleted: boolean | undefined, nextCompleted: boolean | undefined) {
  return nextCompleted === true && previousCompleted !== true;
}

export function isGoalNewlyCompleted(
  previous: { currentValue: number; targetValue: number } | undefined,
  next: { currentValue: number; targetValue: number },
) {
  if (next.targetValue <= 0) return false;
  const wasComplete = previous ? previous.currentValue >= previous.targetValue : false;
  return !wasComplete && next.currentValue >= next.targetValue;
}
