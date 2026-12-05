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
  testerEmail: extraFlag(extra.testerAccountEnabled) === false ? '' : extraString(extra, 'testerEmail'),
  testerPassword: extraFlag(extra.testerAccountEnabled) === false ? '' : extraString(extra, 'testerPassword'),
};

export const isSupabaseConfigured = Boolean(
  publicConfig.supabaseUrl && publicConfig.supabasePublishableKey,
);

export const isTesterPasswordConfigured = Boolean(publicConfig.testerPassword);
