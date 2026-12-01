/**
 * Static EXPO_PUBLIC_* reads for Metro / babel-preset-expo.
 * Computed env lookups are not inlined into production client bundles.
 */
function trimPublic(value: string | undefined) {
  return value && value.trim() ? value.trim() : '';
}

export const expoPublicEnv = {
  supabaseUrl: trimPublic(process.env.EXPO_PUBLIC_SUPABASE_URL),
  supabasePublishableKey: trimPublic(process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY),
  revenueCatIosKey: trimPublic(process.env.EXPO_PUBLIC_REVENUECAT_IOS_API_KEY),
  revenueCatAndroidKey: trimPublic(process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY),
  revenueCatEntitlementId: trimPublic(process.env.EXPO_PUBLIC_REVENUECAT_ENTITLEMENT_ID),
  admobAndroidAppId: trimPublic(process.env.EXPO_PUBLIC_ADMOB_ANDROID_APP_ID),
  admobAndroidBannerUnitId: trimPublic(process.env.EXPO_PUBLIC_ADMOB_ANDROID_BANNER_UNIT_ID),
  admobAndroidInterstitialUnitId: trimPublic(process.env.EXPO_PUBLIC_ADMOB_ANDROID_INTERSTITIAL_UNIT_ID),
  admobIosAppId: trimPublic(process.env.EXPO_PUBLIC_ADMOB_IOS_APP_ID),
  admobIosBannerUnitId: trimPublic(process.env.EXPO_PUBLIC_ADMOB_IOS_BANNER_UNIT_ID),
  admobIosInterstitialUnitId: trimPublic(process.env.EXPO_PUBLIC_ADMOB_IOS_INTERSTITIAL_UNIT_ID),
};
