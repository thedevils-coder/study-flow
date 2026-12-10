export const AD_INTERSTITIAL_COOLDOWN_MS = 2 * 60 * 1000;
export const AD_NAVIGATION_DEBOUNCE_MS = 400;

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

export type NavigationInterstitialInput = {
  adsEnabled: boolean;
  adsReady: boolean;
  paused: boolean;
  showing: boolean;
  appActive: boolean;
  now: number;
  lastShownAt: number;
  lastAttemptAt: number;
  path: string;
  previousPath: string | null;
  isFirstPath: boolean;
  isBack: boolean;
  eligible: boolean;
};

export function canShowNavigationInterstitial(input: NavigationInterstitialInput) {
  if (!input.adsEnabled || !input.adsReady) return false;
  if (!input.appActive || input.paused || input.showing) return false;
  if (input.isFirstPath || input.isBack || !input.eligible) return false;
  if (!input.path || input.path === input.previousPath) return false;
  if (input.lastAttemptAt > 0 && input.now - input.lastAttemptAt < AD_NAVIGATION_DEBOUNCE_MS) return false;
  if (input.lastShownAt > 0 && input.now - input.lastShownAt < AD_INTERSTITIAL_COOLDOWN_MS) return false;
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
