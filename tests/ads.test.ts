import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  AD_CONSENT_TIMEOUT_MS,
  parseTestDeviceIds,
  resolvedCanRequestAds,
  shouldRequestAdsAfterConsent,
} from '@/lib/ad-runtime';
import { adUnitLooksConfigured } from '@/lib/ad-unit';
import { GOOGLE_TEST_AD_IDS } from '@/lib/google-test-ads';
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
  it('shows ads to every signed-in user, including former Pro accounts', () => {
    expect(shouldShowAds(null, 'basic')).toBe(false);
    expect(shouldShowAds(session(), 'basic')).toBe(true);
    expect(
      shouldShowAds(session({ plan: 'pro', subscriptionStatus: 'active', entitlements: ['pro'] }), 'pro'),
    ).toBe(true);
  });

  it('keeps official Google demo IDs as TEST_ADS defaults for banners and interstitials', () => {
    expect(GOOGLE_TEST_AD_IDS.androidAppId).toBe('ca-app-pub-3940256099942544~3347511713');
    expect(GOOGLE_TEST_AD_IDS.androidBanner).toBe('ca-app-pub-3940256099942544/9214589741');
    expect(GOOGLE_TEST_AD_IDS.androidInterstitial).toBe('ca-app-pub-3940256099942544/1033173712');
    expect(GOOGLE_TEST_AD_IDS.androidBanner).not.toBe(GOOGLE_TEST_AD_IDS.androidInterstitial);
  });

  it('enforces a 2-minute interstitial cooldown and event-key dedupe', () => {
    expect(AD_INTERSTITIAL_COOLDOWN_MS).toBe(120_000);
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

  it('retries interstitial and banner load failures instead of hiding forever', () => {
    const provider = readFileSync(path.resolve(__dirname, '../providers/ads-provider.tsx'), 'utf8');
    const banner = readFileSync(path.resolve(__dirname, '../components/BannerAdSlot.tsx'), 'utf8');
    expect(provider).toMatch(/adsReady/);
    expect(provider).toMatch(/AdEventType\.ERROR/);
    expect(provider).toMatch(/MAX_INTERSTITIAL_RETRIES/);
    expect(provider).toMatch(/logAppEvent\('ads'/);
    expect(provider).toMatch(/canRequestAds/);
    expect(provider).toMatch(/setRequestConfiguration/);
    expect(provider).toMatch(/AD_CONSENT_TIMEOUT_MS/);
    expect(provider).toMatch(/usingTestAds/);
    expect(provider).toMatch(/AdsConsentDebugGeography\.OTHER/);
    expect(provider).not.toMatch(/shouldRequestAdsAfterConsent\(\{ canRequestAds, usingTestAds \}\)/);
    expect(banner).toMatch(/adsReady/);
    expect(banner).toMatch(/onLayout/);
    expect(banner).toMatch(/width: '100%'/);
    expect(banner).toMatch(/banner_request/);
    expect(shouldRequestAdsAfterConsent({ canRequestAds: false, usingTestAds: true })).toBe(false);
    expect(shouldRequestAdsAfterConsent({ canRequestAds: false, usingTestAds: false })).toBe(false);
    expect(shouldRequestAdsAfterConsent({ canRequestAds: true, usingTestAds: true })).toBe(true);
    expect(resolvedCanRequestAds({ consentEstablished: false, sdkCanRequestAds: true })).toBe(false);
    expect(resolvedCanRequestAds({ consentEstablished: false })).toBe(false);
    expect(resolvedCanRequestAds({ consentEstablished: true, sdkCanRequestAds: true })).toBe(true);
    expect(resolvedCanRequestAds({ consentEstablished: true, sdkCanRequestAds: false })).toBe(false);
    expect(
      shouldRequestAdsAfterConsent({
        canRequestAds: resolvedCanRequestAds({ consentEstablished: false, sdkCanRequestAds: true }),
        usingTestAds: true,
      }),
    ).toBe(false);
    expect(provider).toMatch(/resolvedCanRequestAds/);
    expect(provider).toMatch(/consentEstablished/);
    expect(parseTestDeviceIds('ABC123, DEF456')).toEqual(['EMULATOR', 'ABC123', 'DEF456']);
    expect(parseTestDeviceIds('ABC123', { includeEmulator: false })).toEqual(['ABC123']);
    expect(AD_CONSENT_TIMEOUT_MS).toBe(8_000);
    expect(banner).toMatch(/MAX_BANNER_RETRIES/);
    expect(banner).toMatch(/setAttempt/);
    expect(adUnitLooksConfigured('ca-app-pub-1234567890123456/1234567890')).toBe(true);
    expect(adUnitLooksConfigured('')).toBe(false);
  });

  it('does not import the native AdMob module on web', () => {
    const web = readFileSync(path.resolve(__dirname, '../providers/ads-provider.web.tsx'), 'utf8');
    expect(web).not.toMatch(/react-native-google-mobile-ads/);
    expect(web).toMatch(/maybeShowInterstitial: \(\) => undefined/);
    expect(web).toMatch(/adsReady: false/);
    const screen = readFileSync(path.resolve(__dirname, '../components/Screen.tsx'), 'utf8');
    expect(screen).toMatch(/BannerAdSlot/);
  });

  it('does not ship native ads', () => {
    expect(existsSync(path.resolve(__dirname, '../components/NativeAdSlot.tsx'))).toBe(false);
    expect(existsSync(path.resolve(__dirname, '../components/NativeAdSlot.web.tsx'))).toBe(false);
    const leoMessage = readFileSync(path.resolve(__dirname, '../components/LeoMessage.tsx'), 'utf8');
    expect(leoMessage).not.toMatch(/NativeAdSlot/);
    const config = readFileSync(path.resolve(__dirname, '../lib/ad-config.ts'), 'utf8');
    expect(config).not.toMatch(/NATIVE_UNIT_ID/);
    expect(config).not.toMatch(/nativeAdUnitId/);
    const example = readFileSync(path.resolve(__dirname, '../.env.example'), 'utf8');
    expect(example).not.toMatch(/NATIVE_UNIT_ID/);
    const docs = readFileSync(path.resolve(__dirname, '../docs/CONFIGURATION.md'), 'utf8');
    expect(docs).not.toMatch(/NATIVE_UNIT_ID/);
  });

  it('places banners on every intended signed-in screen', () => {
    const files = [
      'app/(tabs)/index.tsx',
      'app/(tabs)/plan.tsx',
      'app/(tabs)/focus.tsx',
      'app/(tabs)/progress.tsx',
      'app/(tabs)/profile.tsx',
      'app/leo.tsx',
      'app/settings.tsx',
      'app/task/new.tsx',
      'app/task/[id].tsx',
      'app/goals.tsx',
      'app/ai-history.tsx',
      'app/focus-history.tsx',
      'app/ai-meter.tsx',
      'app/schedule-maker.tsx',
      'app/achievements.tsx',
    ];
    for (const file of files) {
      const source = readFileSync(path.resolve(__dirname, '..', file), 'utf8');
      expect(source, file).toMatch(/Screen|BannerAdSlot/);
    }
    const leo = readFileSync(path.resolve(__dirname, '../app/leo.tsx'), 'utf8');
    expect(leo).toMatch(/BannerAdSlot/);
    const adConfig = readFileSync(path.resolve(__dirname, '../lib/ad-config.ts'), 'utf8');
    expect(adConfig).toMatch(/admobAndroidBannerUnitId/);
    expect(adConfig).toMatch(/admobAndroidInterstitialUnitId/);
    expect(adConfig).not.toMatch(/EAS_BUILD_PROFILE/);
    expect(adConfig).not.toMatch(/NATIVE_UNIT_ID/);
    const appConfig = readFileSync(path.resolve(__dirname, '../app.config.js'), 'utf8');
    expect(appConfig).toMatch(/EAS_BUILD_PROFILE === 'production'/);
    expect(appConfig).toMatch(/useProductionIds/);
    expect(appConfig).toMatch(/testAds/);
    expect(appConfig).toMatch(/assertProductionPublicConfig/);
    expect(appConfig).toMatch(/testAdsConfig/);
    expect(appConfig).toMatch(/productionAdsConfig/);
    expect(appConfig).toMatch(/EXPO_PUBLIC_ADMOB_ANDROID_APP_ID/);
    expect(appConfig).toMatch(/EXPO_PUBLIC_ADMOB_ANDROID_BANNER_UNIT_ID/);
    expect(appConfig).toMatch(/EXPO_PUBLIC_ADMOB_ANDROID_INTERSTITIAL_UNIT_ID/);
  });

  it('shows navigation interstitials globally without blocking or duplicating ads', () => {
    const layout = readFileSync(path.resolve(__dirname, '../app/_layout.tsx'), 'utf8');
    const provider = readFileSync(path.resolve(__dirname, '../providers/ads-provider.tsx'), 'utf8');
    const study = readFileSync(path.resolve(__dirname, '../providers/study-provider.tsx'), 'utf8');
    const focus = readFileSync(path.resolve(__dirname, '../app/(tabs)/focus.tsx'), 'utf8');
    expect(layout).toMatch(/NavigationInterstitialBridge/);
    expect(provider).toMatch(/maybeShowNavigationInterstitial/);
    expect(provider).toMatch(/showingRef/);
    expect(provider).toMatch(/AD_INTERSTITIAL_COOLDOWN_MS/);
    expect(provider).toMatch(/AppState/);
    expect(study).not.toMatch(/maybeShowInterstitial/);
    expect(focus).toMatch(/showBanner=\{!state\.running\}/);
    expect(focus).toMatch(/useAdsPause\('focus-session'/);
  });
});
