import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

import type { PlaySubscriptionRow } from './play-types.ts';
import type { PlaySubscriptionStore } from './play-verify.ts';
import { PlayVerifyError } from './play-verify.ts';

export function createPlaySubscriptionStore(admin: SupabaseClient): PlaySubscriptionStore {
  return {
    async findByPurchaseToken(token: string) {
      const { data, error } = await admin
        .from('subscriptions')
        .select('user_id')
        .eq('purchase_token', token)
        .maybeSingle();
      if (error) throw new PlayVerifyError(error.message || 'Unable to look up the purchase token.', 500, 'store_lookup');
      return data?.user_id ? { user_id: String(data.user_id) } : null;
    },
    async upsert(row: PlaySubscriptionRow) {
      const { error } = await admin.from('subscriptions').upsert(row);
      if (error) throw new PlayVerifyError(error.message || 'Unable to store the verified subscription.', 500, 'store_upsert');
    },
  };
}

export function createServiceClient() {
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceRoleKey) {
    throw new PlayVerifyError('Supabase is not configured.', 503, 'missing_supabase');
  }
  return createClient(supabaseUrl, serviceRoleKey);
}
