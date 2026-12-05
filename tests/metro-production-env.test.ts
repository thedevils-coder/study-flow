import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import { GOOGLE_TEST_AD_IDS, GOOGLE_TEST_PUBLISHER_ID } from '@/lib/google-test-ads';

const ROOT = path.resolve(__dirname, '..');
const GOOGLE_TEST_PUBLISHER = GOOGLE_TEST_PUBLISHER_ID;

const PRODUCTION_FIXTURE = {
  EAS_BUILD_PROFILE: 'production',
  EXPO_PUBLIC_ADMOB_ANDROID_APP_ID: 'ca-app-pub-1111111111111111~2222222222',
  EXPO_PUBLIC_ADMOB_ANDROID_BANNER_UNIT_ID: 'ca-app-pub-1111111111111111/3333333333',
  EXPO_PUBLIC_ADMOB_ANDROID_INTERSTITIAL_UNIT_ID: 'ca-app-pub-1111111111111111/4444444444',
  EXPO_PUBLIC_SUPABASE_URL: 'https://example.supabase.co',
  EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_example_key',
  EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY: 'goog_example_android_key',
  EXPO_PUBLIC_REVENUECAT_ENTITLEMENT_ID: 'basic',
} as const;

const PRIVATE_FIXTURE = {
  SUPABASE_SERVICE_ROLE_KEY: 'super-secret-service-role',
  REVENUECAT_SECRET_API_KEY: 'sk_secret_revenuecat',
  REVENUECAT_WEBHOOK_SECRET: 'whsec_example',
  AI_API_KEY: 'sk-ai-secret',
  GEMINI_API_KEY: 'gemini-secret',
} as const;

const TRACKED_ENV = [
  'EAS_BUILD_PROFILE',
  'EXPO_PUBLIC_ADMOB_ANDROID_APP_ID',
  'EXPO_PUBLIC_ADMOB_ANDROID_BANNER_UNIT_ID',
  'EXPO_PUBLIC_ADMOB_ANDROID_INTERSTITIAL_UNIT_ID',
  'EXPO_PUBLIC_ADMOB_IOS_APP_ID',
  'EXPO_PUBLIC_ADMOB_IOS_BANNER_UNIT_ID',
  'EXPO_PUBLIC_ADMOB_IOS_INTERSTITIAL_UNIT_ID',
  'EXPO_PUBLIC_SUPABASE_URL',
  'EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
  'EXPO_PUBLIC_REVENUECAT_IOS_API_KEY',
  'EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY',
  'EXPO_PUBLIC_REVENUECAT_ENTITLEMENT_ID',
  ...Object.keys(PRIVATE_FIXTURE),
];

const originalEnv = Object.fromEntries(TRACKED_ENV.map((key) => [key, process.env[key]]));

function restoreEnv() {
  for (const key of TRACKED_ENV) {
    const previous = originalEnv[key];
    if (previous === undefined) delete process.env[key];
    else process.env[key] = previous;
  }
}

function applyEnv(env: Record<string, string | undefined>) {
  restoreEnv();
  for (const [key, value] of Object.entries(env)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

function loadExpoConfig() {
  const configPath = require.resolve('../app.config.js');
  delete require.cache[configPath];
  const createConfig = require('../app.config.js') as (input: { config: Record<string, unknown> }) => {
    extra: Record<string, unknown>;
    plugins: unknown[];
  };
  const appJson = require('../app.json') as { expo: Record<string, unknown> };
  return createConfig({ config: appJson.expo });
}

function gmaPlugin(config: { plugins: unknown[] }) {
  const plugin = config.plugins.find(
    (item) => Array.isArray(item) && item[0] === 'react-native-google-mobile-ads',
  ) as [string, { androidAppId?: string; iosAppId?: string }] | undefined;
  if (!plugin?.[1]) throw new Error('react-native-google-mobile-ads plugin missing');
  return plugin[1];
}

function metroTransform(filename: string) {
  const babel = require('@babel/core') as typeof import('@babel/core');
  const result = babel.transformSync(readFileSync(path.join(ROOT, filename), 'utf8'), {
    filename: path.join(ROOT, filename),
    presets: ['babel-preset-expo'],
    babelrc: false,
    configFile: false,
    caller: {
      name: 'metro',
      bundler: 'metro',
      platform: 'android',
      isDev: false,
      isServer: false,
      isReactServer: false,
      projectRoot: ROOT,
      routerRoot: 'app',
    } as import('@babel/core').TransformCaller,
  });
  if (!result?.code) throw new Error(`Failed to transform ${filename}`);
  return result.code;
}

afterEach(() => {
  restoreEnv();
});

describe('production Expo config', () => {
  it('embeds production AdMob, Supabase, and RevenueCat values and omits Google test ad IDs', () => {
    applyEnv({ ...PRODUCTION_FIXTURE, ...PRIVATE_FIXTURE });
    const config = loadExpoConfig();
    const extra = config.extra;
    const ads = extra.ads as Record<string, string>;

    expect(ads.useProductionIds).toBe(true);
    expect(ads.testAds).toBe(false);
    expect(ads.androidAppId).toBe(PRODUCTION_FIXTURE.EXPO_PUBLIC_ADMOB_ANDROID_APP_ID);
    expect(ads.androidBanner).toBe(PRODUCTION_FIXTURE.EXPO_PUBLIC_ADMOB_ANDROID_BANNER_UNIT_ID);
    expect(ads.androidInterstitial).toBe(PRODUCTION_FIXTURE.EXPO_PUBLIC_ADMOB_ANDROID_INTERSTITIAL_UNIT_ID);
    expect(JSON.stringify(ads)).not.toContain(GOOGLE_TEST_PUBLISHER);
    expect(gmaPlugin(config).androidAppId).toBe(PRODUCTION_FIXTURE.EXPO_PUBLIC_ADMOB_ANDROID_APP_ID);
    expect(gmaPlugin(config).androidAppId).not.toContain(GOOGLE_TEST_PUBLISHER);

    expect(extra.EXPO_PUBLIC_SUPABASE_URL).toBe(PRODUCTION_FIXTURE.EXPO_PUBLIC_SUPABASE_URL);
    expect(extra.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY).toBe(
      PRODUCTION_FIXTURE.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    );
    expect(extra.EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY).toBe(
      PRODUCTION_FIXTURE.EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY,
    );
    expect(extra.EXPO_PUBLIC_REVENUECAT_ENTITLEMENT_ID).toBe('basic');

    const extraJson = JSON.stringify(extra);
    expect(extraJson).not.toContain(PRIVATE_FIXTURE.SUPABASE_SERVICE_ROLE_KEY);
    expect(extraJson).not.toContain(PRIVATE_FIXTURE.REVENUECAT_SECRET_API_KEY);
    expect(extraJson).not.toContain(PRIVATE_FIXTURE.REVENUECAT_WEBHOOK_SECRET);
    expect(extraJson).not.toContain(PRIVATE_FIXTURE.AI_API_KEY);
    expect(extraJson).not.toContain(PRIVATE_FIXTURE.GEMINI_API_KEY);
    expect(extra).not.toHaveProperty('SUPABASE_SERVICE_ROLE_KEY');
    expect(extra).not.toHaveProperty('AI_API_KEY');
    expect(extra).not.toHaveProperty('GEMINI_API_KEY');
    expect(extra.testerAccountEnabled).toBe(false);
    expect(extra.testerEmail).toBe('');
    expect(extra.testerPassword).toBe('');
  });

  it('fails the production build when required Android AdMob IDs are missing', () => {
    applyEnv({
      ...PRODUCTION_FIXTURE,
      EXPO_PUBLIC_ADMOB_ANDROID_BANNER_UNIT_ID: undefined,
    });
    expect(() => loadExpoConfig()).toThrow(
      /missing required environment variables: EXPO_PUBLIC_ADMOB_ANDROID_BANNER_UNIT_ID/,
    );
  });

  it('fails the production build when AdMob IDs are Google test IDs', () => {
    applyEnv({
      ...PRODUCTION_FIXTURE,
      EXPO_PUBLIC_ADMOB_ANDROID_APP_ID: GOOGLE_TEST_AD_IDS.androidAppId,
      EXPO_PUBLIC_ADMOB_ANDROID_BANNER_UNIT_ID: GOOGLE_TEST_AD_IDS.androidBanner,
      EXPO_PUBLIC_ADMOB_ANDROID_INTERSTITIAL_UNIT_ID: GOOGLE_TEST_AD_IDS.androidInterstitial,
    });
    expect(() => loadExpoConfig()).toThrow(/not Google test IDs/);
  });

  it('fails the production build when Supabase or RevenueCat Android config is missing', () => {
    applyEnv({
      ...PRODUCTION_FIXTURE,
      EXPO_PUBLIC_SUPABASE_URL: undefined,
      EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY: undefined,
    });
    expect(() => loadExpoConfig()).toThrow(
      /EXPO_PUBLIC_SUPABASE_URL, EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY/,
    );
  });

  it('fails the production build when the Android Play public SDK key is not goog_', () => {
    applyEnv({
      ...PRODUCTION_FIXTURE,
      EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY: 'appl_ios_key_accidentally',
    });
    expect(() => loadExpoConfig()).toThrow(/Google Play public SDK key \(goog_/);
  });
});

describe('development and preview Expo config', () => {
  it.each(['development', 'preview', undefined] as const)(
    'uses Google test AdMob IDs when EAS_BUILD_PROFILE is %s, even if production env is set',
    (profile) => {
      applyEnv({
        ...PRODUCTION_FIXTURE,
        EAS_BUILD_PROFILE: profile,
      });
      const config = loadExpoConfig();
      const extra = config.extra;
      const ads = extra.ads as Record<string, string | boolean>;
      expect(ads.useProductionIds).toBe(false);
      expect(ads.testAds).toBe(true);
      expect(ads.androidAppId).toBe(GOOGLE_TEST_AD_IDS.androidAppId);
      expect(ads.androidBanner).toBe('ca-app-pub-3940256099942544/9214589741');
      expect(ads.androidInterstitial).toBe('ca-app-pub-3940256099942544/1033173712');
      expect(ads.iosBanner).toBe(GOOGLE_TEST_AD_IDS.iosBanner);
      expect(gmaPlugin(config).androidAppId).toBe(GOOGLE_TEST_AD_IDS.androidAppId);
      expect(JSON.stringify(ads)).not.toContain(PRODUCTION_FIXTURE.EXPO_PUBLIC_ADMOB_ANDROID_BANNER_UNIT_ID);
    },
  );

  it('does not mix production AdMob IDs into TEST_ADS extra or the native App ID plugin', () => {
    applyEnv(PRODUCTION_FIXTURE);
    applyEnv({
      ...PRODUCTION_FIXTURE,
      EAS_BUILD_PROFILE: 'preview',
    });
    const preview = loadExpoConfig();
    applyEnv(PRODUCTION_FIXTURE);
    const production = loadExpoConfig();
    const previewAds = preview.extra.ads as Record<string, string | boolean>;
    const productionAds = production.extra.ads as Record<string, string | boolean>;
    expect(previewAds.testAds).toBe(true);
    expect(productionAds.testAds).toBe(false);
    expect(previewAds.androidBanner).not.toBe(productionAds.androidBanner);
    expect(gmaPlugin(preview).androidAppId).not.toBe(gmaPlugin(production).androidAppId);
    expect(String(gmaPlugin(preview).androidAppId)).toContain(GOOGLE_TEST_PUBLISHER);
    expect(String(gmaPlugin(production).androidAppId)).not.toContain(GOOGLE_TEST_PUBLISHER);
  });
});

describe('production Metro inlining', () => {
  it('inlines production AdMob, Supabase, and RevenueCat values and keeps Google test IDs out of client modules', () => {
    applyEnv({ ...PRODUCTION_FIXTURE, ...PRIVATE_FIXTURE });
    const publicEnv = metroTransform('lib/expo-public-env.ts');
    const adConfig = metroTransform('lib/ad-config.ts');
    const config = metroTransform('lib/config.ts');

    expect(publicEnv).toContain(PRODUCTION_FIXTURE.EXPO_PUBLIC_ADMOB_ANDROID_APP_ID);
    expect(publicEnv).toContain(PRODUCTION_FIXTURE.EXPO_PUBLIC_ADMOB_ANDROID_BANNER_UNIT_ID);
    expect(publicEnv).toContain(PRODUCTION_FIXTURE.EXPO_PUBLIC_ADMOB_ANDROID_INTERSTITIAL_UNIT_ID);
    expect(publicEnv).toContain(PRODUCTION_FIXTURE.EXPO_PUBLIC_SUPABASE_URL);
    expect(publicEnv).toContain(PRODUCTION_FIXTURE.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
    expect(publicEnv).toContain(PRODUCTION_FIXTURE.EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY);
    expect(publicEnv).not.toContain(GOOGLE_TEST_PUBLISHER);
    expect(publicEnv).not.toContain(PRIVATE_FIXTURE.SUPABASE_SERVICE_ROLE_KEY);
    expect(publicEnv).not.toContain(PRIVATE_FIXTURE.AI_API_KEY);
    expect(publicEnv).not.toContain(PRIVATE_FIXTURE.GEMINI_API_KEY);

    expect(adConfig).not.toContain(GOOGLE_TEST_PUBLISHER);
    expect(adConfig).not.toContain('EAS_BUILD_PROFILE');
    expect(adConfig).not.toMatch(/process\.env\[/);

    expect(config).not.toContain(PRIVATE_FIXTURE.SUPABASE_SERVICE_ROLE_KEY);
    expect(config).not.toContain(PRIVATE_FIXTURE.REVENUECAT_SECRET_API_KEY);
    expect(config).not.toMatch(/process\.env\.EXPO_PUBLIC_TESTER_/);
  });

  it('does not inline Google test AdMob IDs into production client env when production IDs are configured', () => {
    applyEnv(PRODUCTION_FIXTURE);
    const publicEnv = metroTransform('lib/expo-public-env.ts');
    expect(publicEnv).not.toContain(GOOGLE_TEST_AD_IDS.androidBanner);
    expect(publicEnv).not.toContain(GOOGLE_TEST_AD_IDS.androidInterstitial);
    expect(publicEnv).not.toContain(GOOGLE_TEST_AD_IDS.androidAppId);
  });
});

describe('client env source', () => {
  it('uses only static EXPO_PUBLIC_ member access', () => {
    const publicEnv = readFileSync(path.join(ROOT, 'lib/expo-public-env.ts'), 'utf8');
    const adConfig = readFileSync(path.join(ROOT, 'lib/ad-config.ts'), 'utf8');
    const config = readFileSync(path.join(ROOT, 'lib/config.ts'), 'utf8');
    expect(publicEnv).not.toMatch(/process\.env\[[^\]]+\]/);
    expect(adConfig).not.toMatch(/process\.env\[[^\]]+\]/);
    expect(config).not.toMatch(/process\.env\[[^\]]+\]/);
    expect(adConfig).not.toMatch(/EAS_BUILD_PROFILE/);
    expect(config).not.toMatch(/EAS_BUILD_PROFILE/);
    expect(publicEnv).not.toMatch(/EAS_BUILD_PROFILE/);
    expect(adConfig).not.toMatch(/3940256099942544/);
    expect(config).not.toMatch(/SERVICE_ROLE/);
    expect(publicEnv).not.toMatch(/SERVICE_ROLE|AI_API_KEY|GEMINI_API_KEY|REVENUECAT_SECRET|TESTER_/);
  });
});
