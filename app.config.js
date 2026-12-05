/**
 * Dynamic Expo config.
 *
 * Preview / development / local builds must run the JS bundle that ships
 * inside the APK. Checking u.expo.dev on launch is what produced:
 *   java.io.IOException: Failed to download remote update
 *
 * Production keeps EAS Updates enabled so a future release can still ship
 * OTA JS. ON_ERROR_RECOVERY means a missing first update still boots the
 * embedded bundle instead of crashing.
 *
 * EAS_BUILD_PROFILE is read here in Node during prebuild / config evaluation.
 * That value is not inlined into client JS; production vs TEST_ADS AdMob IDs
 * are written into `extra.ads` instead.
 */
const { GOOGLE_TEST_AD_IDS, isGoogleTestAdId } = require('./lib/google-test-ads');

function publicString(name) {
  const value = process.env[name];
  return value && String(value).trim() ? String(value).trim() : '';
}

function productionAdIdsFromEnv() {
  return {
    androidAppId: publicString('EXPO_PUBLIC_ADMOB_ANDROID_APP_ID'),
    androidBanner: publicString('EXPO_PUBLIC_ADMOB_ANDROID_BANNER_UNIT_ID'),
    androidInterstitial: publicString('EXPO_PUBLIC_ADMOB_ANDROID_INTERSTITIAL_UNIT_ID'),
    iosAppId: publicString('EXPO_PUBLIC_ADMOB_IOS_APP_ID'),
    iosBanner: publicString('EXPO_PUBLIC_ADMOB_IOS_BANNER_UNIT_ID'),
    iosInterstitial: publicString('EXPO_PUBLIC_ADMOB_IOS_INTERSTITIAL_UNIT_ID'),
  };
}

function assertProductionPublicConfig() {
  const missing = [
    'EXPO_PUBLIC_ADMOB_ANDROID_APP_ID',
    'EXPO_PUBLIC_ADMOB_ANDROID_BANNER_UNIT_ID',
    'EXPO_PUBLIC_ADMOB_ANDROID_INTERSTITIAL_UNIT_ID',
    'EXPO_PUBLIC_SUPABASE_URL',
    'EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
    'EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY',
  ].filter((name) => !publicString(name));

  if (missing.length) {
    throw new Error(
      `Production EAS build is missing required environment variables: ${missing.join(', ')}.`,
    );
  }

  const productionAdIds = productionAdIdsFromEnv();
  const androidIds = [productionAdIds.androidAppId, productionAdIds.androidBanner, productionAdIds.androidInterstitial];
  if (androidIds.some(isGoogleTestAdId)) {
    throw new Error(
      'Production AdMob IDs must be real AdMob units, not Google test IDs (publisher 3940256099942544).',
    );
  }

  const androidPlayKey = publicString('EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY');
  if (androidPlayKey && !androidPlayKey.startsWith('goog_')) {
    throw new Error(
      'Production EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY must be the Google Play public SDK key (goog_...) for com.prabhjotkaur.studyflow, not an Apple or Test Store key.',
    );
  }
}

function productionAdsConfig() {
  const ids = productionAdIdsFromEnv();
  return {
    testAds: false,
    useProductionIds: true,
    ...ids,
    testDeviceIds: publicString('EXPO_PUBLIC_ADMOB_TEST_DEVICE_IDS'),
  };
}

function testAdsConfig() {
  return {
    testAds: true,
    useProductionIds: false,
    androidAppId: GOOGLE_TEST_AD_IDS.androidAppId,
    androidBanner: GOOGLE_TEST_AD_IDS.androidBanner,
    androidInterstitial: GOOGLE_TEST_AD_IDS.androidInterstitial,
    iosAppId: GOOGLE_TEST_AD_IDS.iosAppId,
    iosBanner: GOOGLE_TEST_AD_IDS.iosBanner,
    iosInterstitial: GOOGLE_TEST_AD_IDS.iosInterstitial,
    testDeviceIds: publicString('EXPO_PUBLIC_ADMOB_TEST_DEVICE_IDS'),
  };
}

module.exports = ({ config }) => {
  const isProductionBuild = process.env.EAS_BUILD_PROFILE === 'production';
  if (isProductionBuild) assertProductionPublicConfig();

  const ads = isProductionBuild ? productionAdsConfig() : testAdsConfig();
  if (isProductionBuild && (ads.testAds || [ads.androidAppId, ads.androidBanner, ads.androidInterstitial].some(isGoogleTestAdId))) {
    throw new Error('Production ads config leaked TEST_ADS demo units.');
  }
  if (!isProductionBuild && (!ads.testAds || !isGoogleTestAdId(ads.androidBanner) || !isGoogleTestAdId(ads.androidInterstitial))) {
    throw new Error('TEST_ADS builds must use Google demo banner and interstitial units.');
  }

  return {
    ...config,
    extra: {
      ...(config.extra || {}),
      testerAccountEnabled: false,
      testerEmail: '',
      testerPassword: '',
      ads,
      EXPO_PUBLIC_SUPABASE_URL: publicString('EXPO_PUBLIC_SUPABASE_URL'),
      EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: publicString('EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY'),
      EXPO_PUBLIC_REVENUECAT_IOS_API_KEY: publicString('EXPO_PUBLIC_REVENUECAT_IOS_API_KEY'),
      EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY: publicString('EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY'),
      EXPO_PUBLIC_REVENUECAT_ENTITLEMENT_ID: publicString('EXPO_PUBLIC_REVENUECAT_ENTITLEMENT_ID') || 'basic',
    },
    plugins: [
      ...(config.plugins || []),
      [
        'react-native-google-mobile-ads',
        {
          androidAppId: ads.androidAppId,
          iosAppId: ads.iosAppId || undefined,
        },
      ],
      './plugins/withGoogleMobileAdsKotlinCompat',
      './plugins/withAndroidPlayCompatibility',
    ],
    runtimeVersion: {
      policy: 'appVersion',
    },
    updates: {
      url: 'https://u.expo.dev/645e516b-e914-4448-84a6-b52edcc2c849',
      enabled: isProductionBuild,
      checkAutomatically: isProductionBuild ? 'ON_ERROR_RECOVERY' : 'NEVER',
      fallbackToCacheTimeout: 0,
    },
  };
};
