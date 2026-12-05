import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

import type { PlaySubscriptionRow } from './play-types.ts';
import type { PlaySubscriptionStore } from './play-verify.ts';
import { PlayVerifyError } from './play-verify.ts';

const SUBSCRIPTION_COLUMNS =
  'user_id, provider, entitlement_id, entitlement_ids, product_id, state, expires_at, will_renew, purchase_token, order_id, linked_purchase_token, play_state, updated_at';

function asRow(data: PlaySubscriptionRow | null | undefined) {
  return data?.user_id ? data : null;
}

export function createPlaySubscriptionStore(admin: SupabaseClient): PlaySubscriptionStore {
  return {
    async findByPurchaseToken(token: string) {
      const { data, error } = await admin
        .from('subscriptions')
        .select(SUBSCRIPTION_COLUMNS)
        .eq('purchase_token', token)
        .maybeSingle();
      if (error) throw new PlayVerifyError(error.message || 'Unable to look up the purchase token.', 500, 'store_lookup');
      if (data) return asRow(data as PlaySubscriptionRow);
      const linked = await admin
        .from('subscriptions')
        .select(SUBSCRIPTION_COLUMNS)
        .eq('linked_purchase_token', token)
        .maybeSingle();
      if (linked.error) {
        throw new PlayVerifyError(linked.error.message || 'Unable to look up the purchase token.', 500, 'store_lookup');
      }
      return asRow(linked.data as PlaySubscriptionRow | null);
    },
    async findByUserId(userId: string) {
      const { data, error } = await admin
        .from('subscriptions')
        .select(SUBSCRIPTION_COLUMNS)
        .eq('user_id', userId)
        .maybeSingle();
      if (error) throw new PlayVerifyError(error.message || 'Unable to look up the subscription.', 500, 'store_lookup');
      return asRow(data as PlaySubscriptionRow | null);
    },
    async upsert(row: PlaySubscriptionRow) {
      const { error } = await admin.rpc('upsert_play_subscription', { p_row: row });
      if (!error) return;
      const message = error.message || 'Unable to store the verified subscription.';
      if (/token_in_use/.test(message)) {
        throw new PlayVerifyError('This Google Play purchase already belongs to another Study Flow account.', 403, 'token_in_use');
      }
      if (/linked_token_in_use/.test(message)) {
        throw new PlayVerifyError('This Google Play purchase already belongs to another Study Flow account.', 403, 'linked_token_in_use');
      }
      throw new PlayVerifyError(message, 500, 'store_upsert');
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
