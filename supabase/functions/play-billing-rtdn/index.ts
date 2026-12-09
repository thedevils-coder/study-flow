/// <reference path="../runtime.d.ts" />
import { applyPlayRtdn } from '../_shared/play-handlers.ts';
import { createPlayDeveloperApi } from '../_shared/google-play-api.ts';
import { createPlaySubscriptionStore, createServiceClient } from '../_shared/play-store.ts';
import { PlayVerifyError } from '../_shared/play-verify.ts';

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });

  try {
    const payload = (await req.json().catch(() => ({}))) as { message?: { data?: string } };
    const result = await applyPlayRtdn({
      auth: {
        authorization: req.headers.get('authorization'),
        serviceAccountEmail: Deno.env.get('GOOGLE_PLAY_RTDN_SERVICE_ACCOUNT'),
        audience: Deno.env.get('GOOGLE_PLAY_RTDN_AUDIENCE'),
      },
      body: payload,
      play: createPlayDeveloperApi(),
      store: createPlaySubscriptionStore(createServiceClient()),
    });
    return new Response(result.body, { status: result.status });
  } catch (error) {
    if (error instanceof PlayVerifyError) {
      return new Response(error.message, { status: error.status });
    }
    const message = error instanceof Error ? error.message : 'Unable to process Play notification.';
    return new Response(message, { status: 500 });
  }
});
