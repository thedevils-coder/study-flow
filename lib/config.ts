import { extraString, readExpoExtra } from '@/lib/expo-extra';
import { expoPublicEnv } from '@/lib/expo-public-env';
import { extraFlag } from '@/lib/tester-core';
import { normalizeSupabaseUrl } from '@/lib/supabase-url';

const extra = readExpoExtra();

export const publicConfig = {
  supabaseUrl: normalizeSupabaseUrl(
    expoPublicEnv.supabaseUrl || extraString(extra, 'EXPO_PUBLIC_SUPABASE_URL'),
  ),
  supabasePublishableKey:
    expoPublicEnv.supabasePublishableKey || extraString(extra, 'EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY'),
  revenueCatIosKey: expoPublicEnv.revenueCatIosKey || extraString(extra, 'EXPO_PUBLIC_REVENUECAT_IOS_API_KEY'),
  revenueCatAndroidKey:
    expoPublicEnv.revenueCatAndroidKey || extraString(extra, 'EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY'),
  revenueCatEntitlementId:
    expoPublicEnv.revenueCatEntitlementId || extraString(extra, 'EXPO_PUBLIC_REVENUECAT_ENTITLEMENT_ID') || 'basic',
  testerEmail: extraFlag(extra.testerAccountEnabled) === false ? '' : extraString(extra, 'testerEmail'),
  testerPassword: extraFlag(extra.testerAccountEnabled) === false ? '' : extraString(extra, 'testerPassword'),
};

export const isSupabaseConfigured = Boolean(
  publicConfig.supabaseUrl && publicConfig.supabasePublishableKey,
);

export const isTesterPasswordConfigured = Boolean(publicConfig.testerPassword);

export const isRevenueCatConfigured = (platform: string) => {
  if (platform === 'ios') return Boolean(publicConfig.revenueCatIosKey);
  if (platform === 'android') return Boolean(publicConfig.revenueCatAndroidKey);
  return false;
};
