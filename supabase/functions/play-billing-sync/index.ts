/// <reference path="../runtime.d.ts" />
import { createClient } from 'npm:@supabase/supabase-js@2';

import { createPlayDeveloperApi } from '../_shared/google-play-api.ts';
import { syncPlayPurchase } from '../_shared/play-handlers.ts';
import { createPlaySubscriptionStore } from '../_shared/play-store.ts';
import { PlayVerifyError } from '../_shared/play-verify.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json',
    },
  });

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY');
    const supabaseServiceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!supabaseUrl || !supabaseAnonKey || !supabaseServiceRoleKey) {
      return json({ error: 'Supabase is not configured.' }, 503);
    }

    const authorization = req.headers.get('Authorization');
    if (!authorization) return json({ error: 'Missing Authorization header.' }, 401);

    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authorization } },
    });
    const {
      data: { user },
      error: userError,
    } = await userClient.auth.getUser();
    if (userError || !user) return json({ error: 'Unable to verify authenticated user.' }, 401);

    const payload = (await req.json().catch(() => ({}))) as {
      purchaseToken?: unknown;
      productId?: unknown;
    };

    const admin = createClient(supabaseUrl, supabaseServiceRoleKey);
    const result = await syncPlayPurchase({
      userId: user.id,
      purchaseToken: payload.purchaseToken,
      claimedProductId: payload.productId,
      play: createPlayDeveloperApi(),
      store: createPlaySubscriptionStore(admin),
    });
    return json(result);
  } catch (error) {
    if (error instanceof PlayVerifyError) {
      return json({ error: error.message, code: error.code }, error.status);
    }
    const message = error instanceof Error ? error.message : 'Unable to verify Google Play purchase.';
    return json({ error: message }, 500);
  }
});
