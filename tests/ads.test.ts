import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { GOOGLE_TEST_AD_IDS, nativeAdUnitId } from '@/lib/ad-config';
import {
  AD_INTERSTITIAL_COOLDOWN_MS,
  canShowInterstitial,
  isGoalNewlyCompleted,
  isTaskNewlyCompleted,
} from '@/lib/ads-policy';
import { shouldShowAds } from '@/lib/plans';
import type { UserSession } from '@/types';

const session = (overrides: Partial<UserSession> = {}): UserSession => ({
  id: 'user',
  email: 'a@b.c',
  name: 'Student',
  role: 'user',
  plan: 'basic',
  subscriptionStatus: 'none',
  entitlements: [],
  ...overrides,
});

describe('ad eligibility', () => {
  it('shows ads only to signed-in Basic users', () => {
    expect(shouldShowAds(null, 'basic')).toBe(false);
    expect(shouldShowAds(session(), 'basic')).toBe(true);
    expect(
      shouldShowAds(session({ plan: 'pro', subscriptionStatus: 'active', entitlements: ['pro'] }), 'pro'),
    ).toBe(false);
  });

  it('keeps official Google test IDs as development defaults', () => {
    expect(GOOGLE_TEST_AD_IDS.androidAppId).toMatch(/^ca-app-pub-3940256099942544~/);
    expect(GOOGLE_TEST_AD_IDS.androidBanner).toMatch(/^ca-app-pub-3940256099942544\//);
    expect(GOOGLE_TEST_AD_IDS.androidNative).toBe('ca-app-pub-3940256099942544/2247696110');
    expect(GOOGLE_TEST_AD_IDS.iosNative).toBe('ca-app-pub-3940256099942544/3986624511');
    expect(GOOGLE_TEST_AD_IDS.androidBanner).not.toBe(GOOGLE_TEST_AD_IDS.androidNative);
    expect(nativeAdUnitId('android')).toBe(GOOGLE_TEST_AD_IDS.androidNative);
  });

  it('enforces a 3-minute interstitial cooldown and event-key dedupe', () => {
    expect(AD_INTERSTITIAL_COOLDOWN_MS).toBe(180_000);
    const seen = new Set<string>(['task-complete:1']);
    expect(
      canShowInterstitial({
        adsEnabled: true,
        now: 200_000,
        lastShownAt: 10_000,
        eventKey: 'task-complete:2',
        seenEventKeys: seen,
      }),
    ).toBe(true);
    expect(
      canShowInterstitial({
        adsEnabled: true,
        now: 200_000,
        lastShownAt: 50_000,
        eventKey: 'task-complete:1',
        seenEventKeys: seen,
      }),
    ).toBe(false);
    expect(
      canShowInterstitial({
        adsEnabled: true,
        now: 100_000,
        lastShownAt: 50_000,
        eventKey: 'task-complete:3',
        seenEventKeys: new Set(),
      }),
    ).toBe(false);
    expect(
      canShowInterstitial({
        adsEnabled: false,
        now: 200_000,
        lastShownAt: 0,
        eventKey: 'task-complete:4',
        seenEventKeys: new Set(),
      }),
    ).toBe(false);
  });

  it('only fires completion ads on the false-to-true transition', () => {
    expect(isTaskNewlyCompleted(false, true)).toBe(true);
    expect(isTaskNewlyCompleted(true, true)).toBe(false);
    expect(isGoalNewlyCompleted({ currentValue: 4, targetValue: 5 }, { currentValue: 5, targetValue: 5 })).toBe(true);
    expect(isGoalNewlyCompleted({ currentValue: 5, targetValue: 5 }, { currentValue: 6, targetValue: 5 })).toBe(false);
  });

  it('does not import the native AdMob module on web', () => {
    const web = readFileSync(path.resolve(__dirname, '../providers/ads-provider.web.tsx'), 'utf8');
    expect(web).not.toMatch(/react-native-google-mobile-ads/);
    expect(web).toMatch(/maybeShowInterstitial: \(\) => undefined/);
    const nativeWeb = readFileSync(path.resolve(__dirname, '../components/NativeAdSlot.web.tsx'), 'utf8');
    expect(nativeWeb).not.toMatch(/react-native-google-mobile-ads/);
    const screen = readFileSync(path.resolve(__dirname, '../components/Screen.tsx'), 'utf8');
    expect(screen).toMatch(/BannerAdSlot/);
    const leoMessage = readFileSync(path.resolve(__dirname, '../components/LeoMessage.tsx'), 'utf8');
    expect(leoMessage).toMatch(/NativeAdSlot/);
  });
});
