import { PLAY_PACKAGE_NAME } from './play-subscription.ts';
import type { PlaySubscriptionPurchaseV2, PubSubPush } from './play-types.ts';
import {
  assertNotificationPackage,
  assertRtdnGoogleOidc,
  decodePubSubMessage,
  purchaseTokenFromNotification,
  type RtdnAuthInput,
} from './play-rtdn.ts';
import {
  assertObfuscatedAccountId,
  assertPackageName,
  clientSnapshotFromMapped,
  mapVerifiedPurchase,
  persistVerifiedPurchase,
  rtdnUserId,
  shouldForceRefunded,
  type PlaySubscriptionStore,
  PlayVerifyError,
  requirePurchaseToken,
} from './play-verify.ts';

export type PlayDeveloperApi = {
  getSubscriptionPurchase(purchaseToken: string): Promise<PlaySubscriptionPurchaseV2>;
  acknowledgeSubscription(productId: string, purchaseToken: string): Promise<void>;
};

export type SyncPurchaseInput = {
  userId: string;
  purchaseToken: unknown;
  claimedProductId?: unknown;
  packageName?: string | null;
  play: PlayDeveloperApi;
  store: PlaySubscriptionStore;
};

export async function syncPlayPurchase(input: SyncPurchaseInput) {
  const purchaseToken = requirePurchaseToken(input.purchaseToken);
  assertPackageName(input.packageName, PLAY_PACKAGE_NAME);

  let purchase: PlaySubscriptionPurchaseV2;
  try {
    purchase = await input.play.getSubscriptionPurchase(purchaseToken);
  } catch (error) {
    throw wrapPlayApiError(error);
  }

  const claimedProductId = typeof input.claimedProductId === 'string' ? input.claimedProductId : null;
  const mapped = mapVerifiedPurchase(purchase, { claimedProductId });
  assertObfuscatedAccountId(input.userId, mapped.obfuscatedAccountId);
  await persistVerifiedPurchase(input.store, input.userId, purchaseToken, mapped);

  if (mapped.acknowledgementPending) {
    try {
      await input.play.acknowledgeSubscription(mapped.productId, purchaseToken);
    } catch (error) {
      throw wrapPlayApiError(error);
    }
  }

  return {
    ok: true as const,
    subscription: clientSnapshotFromMapped(mapped),
  };
}

export type RtdnInput = {
  auth: RtdnAuthInput;
  body: PubSubPush;
  play: PlayDeveloperApi;
  store: PlaySubscriptionStore;
};

export async function applyPlayRtdn(input: RtdnInput) {
  await assertRtdnGoogleOidc(input.auth);
  const notification = decodePubSubMessage(input.body);
  if (!notification || notification.testNotification) {
    return { status: 200, body: 'ok' };
  }

  assertNotificationPackage(notification);
  const purchaseToken = purchaseTokenFromNotification(notification);
  if (!purchaseToken) return { status: 200, body: 'ok' };

  let purchase: PlaySubscriptionPurchaseV2;
  try {
    purchase = await input.play.getSubscriptionPurchase(purchaseToken);
  } catch (error) {
    throw wrapPlayApiError(error);
  }

  const mapped = mapVerifiedPurchase(purchase, {
    forceRefunded: shouldForceRefunded(
      notification.subscriptionNotification?.notificationType,
      Boolean(notification.voidedPurchaseNotification),
    ),
  });

  const existing =
    (await input.store.findByPurchaseToken(purchaseToken)) ||
    (mapped.linkedPurchaseToken ? await input.store.findByPurchaseToken(mapped.linkedPurchaseToken) : null) ||
    (mapped.obfuscatedAccountId ? await input.store.findByUserId(mapped.obfuscatedAccountId) : null);
  const userId = rtdnUserId(mapped.obfuscatedAccountId, existing?.user_id ?? null);
  if (!userId) {
    return { status: 200, body: 'ok' };
  }
  if (mapped.obfuscatedAccountId) {
    assertObfuscatedAccountId(userId, mapped.obfuscatedAccountId);
  }

  await persistVerifiedPurchase(input.store, userId, purchaseToken, mapped);
  if (mapped.acknowledgementPending) {
    try {
      await input.play.acknowledgeSubscription(mapped.productId, purchaseToken);
    } catch (error) {
      throw wrapPlayApiError(error);
    }
  }
  return { status: 200, body: 'ok' };
}

function wrapPlayApiError(error: unknown): never {
  if (error instanceof PlayVerifyError) throw error;
  const status = error && typeof error === 'object' && 'status' in error ? Number((error as { status?: number }).status) : 502;
  const message = error instanceof Error ? error.message : 'Google Play could not verify this purchase.';
  if (status === 404 || status === 400) {
    throw new PlayVerifyError(message || 'Google Play could not verify this purchase token.', 400, 'invalid_token');
  }
  throw new PlayVerifyError(message || 'Google Play verification is temporarily unavailable.', status >= 500 ? status : 502, 'play_unavailable');
}
