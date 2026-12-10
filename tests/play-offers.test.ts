import { describe, expect, it } from 'vitest';

import {
  isEligibleNavigationPath,
  isStackBackNavigation,
  normalizeNavigationPath,
} from '@/lib/ads-navigation';
import {
  AD_INTERSTITIAL_COOLDOWN_MS,
  canShowNavigationInterstitial,
} from '@/lib/ads-policy';

describe('global navigation interstitial gating', () => {
  const base = {
    adsEnabled: true,
    adsReady: true,
    paused: false,
    showing: false,
    appActive: true,
    now: 200_000,
    lastShownAt: 10_000,
    lastAttemptAt: 0,
    path: '/plan',
    previousPath: '/',
    isFirstPath: false,
    isBack: false,
    eligible: true,
  };

  it('uses a 120-second global cooldown', () => {
    expect(AD_INTERSTITIAL_COOLDOWN_MS).toBe(120_000);
    expect(canShowNavigationInterstitial(base)).toBe(true);
    expect(
      canShowNavigationInterstitial({
        ...base,
        lastShownAt: 100_000,
        now: 200_000,
      }),
    ).toBe(false);
    expect(
      canShowNavigationInterstitial({
        ...base,
        lastShownAt: 70_000,
        now: 200_000,
      }),
    ).toBe(true);
  });

  it('skips first path, back navigation, ineligible screens, and paused states', () => {
    expect(canShowNavigationInterstitial({ ...base, isFirstPath: true })).toBe(false);
    expect(canShowNavigationInterstitial({ ...base, isBack: true })).toBe(false);
    expect(canShowNavigationInterstitial({ ...base, eligible: false })).toBe(false);
    expect(canShowNavigationInterstitial({ ...base, paused: true })).toBe(false);
    expect(canShowNavigationInterstitial({ ...base, showing: true })).toBe(false);
    expect(canShowNavigationInterstitial({ ...base, adsReady: false })).toBe(false);
    expect(canShowNavigationInterstitial({ ...base, appActive: false })).toBe(false);
  });

  it('treats Home, Focus, Notes tools, and Study Planner as eligible', () => {
    expect(isEligibleNavigationPath('/')).toBe(true);
    expect(isEligibleNavigationPath('/(tabs)/focus')).toBe(true);
    expect(isEligibleNavigationPath('/plan')).toBe(true);
    expect(isEligibleNavigationPath('/ai-meter')).toBe(true);
    expect(isEligibleNavigationPath('/leo')).toBe(true);
    expect(isEligibleNavigationPath('/settings')).toBe(false);
    expect(isEligibleNavigationPath('/task/new')).toBe(false);
    expect(isEligibleNavigationPath('/legal')).toBe(false);
    expect(normalizeNavigationPath('/(tabs)/index')).toBe('/');
    expect(isStackBackNavigation('/ai-result/abc', '/ai-meter')).toBe(false);
    expect(isStackBackNavigation('/task/abc', '/task')).toBe(true);
  });
});
