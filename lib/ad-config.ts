import { parseTestDeviceIds } from '@/lib/ad-runtime';
import { isGoogleTestAdId } from '@/lib/ad-unit';
import { extraRecord, extraString, readExpoExtra } from '@/lib/expo-extra';
import { expoPublicEnv } from '@/lib/expo-public-env';

export { AD_INTERSTITIAL_COOLDOWN_MS } from '@/lib/ads-policy';

function extraAds() {
  return extraRecord(readExpoExtra(), 'ads');
}

function extraAdString(key: string) {
  return extraString(extraAds(), key);
}

export function isTestAdsBuild() {
  const value = extraAds().testAds;
  return value === true || value === 'true';
}

/**
 * Ad unit IDs come from Expo extra first. app.config.js writes production IDs
 * only for EAS production, and official Google test IDs for every other profile.
 * Static EXPO_PUBLIC_* reads are a Metro-inlined fallback for production.
 */
export function googleMobileAdsAppIds() {
  return {
    android: extraAdString('androidAppId') || expoPublicEnv.admobAndroidAppId,
    ios: extraAdString('iosAppId') || expoPublicEnv.admobIosAppId,
  };
}

export function bannerAdUnitId(platform: 'android' | 'ios' | 'web' | string) {
  if (platform === 'ios') return extraAdString('iosBanner') || expoPublicEnv.admobIosBannerUnitId;
  return extraAdString('androidBanner') || expoPublicEnv.admobAndroidBannerUnitId;
}

export function interstitialAdUnitId(platform: 'android' | 'ios' | 'web' | string) {
  if (platform === 'ios') {
    return extraAdString('iosInterstitial') || expoPublicEnv.admobIosInterstitialUnitId;
  }
  return extraAdString('androidInterstitial') || expoPublicEnv.admobAndroidInterstitialUnitId;
}

export { adUnitLooksConfigured, isGoogleTestAdId } from '@/lib/ad-unit';

export function adTestDeviceIds() {
  return parseTestDeviceIds(extraAdString('testDeviceIds'), { includeEmulator: isTestAdsBuild() });
}

export function usingGoogleTestAds(platform: 'android' | 'ios' | 'web' | string) {
  return isTestAdsBuild() && isGoogleTestAdId(bannerAdUnitId(platform)) && isGoogleTestAdId(interstitialAdUnitId(platform));
}
