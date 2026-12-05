import {
  isPlayProProductId,
  PLAY_BILLING_PROVIDER,
  PLAY_PACKAGE_NAME,
  snapshotFromEligibility,
  subscriptionStatusFromPlayState,
  type PlayMappedState,
  type PlayProProductId,
} from './play-subscription.ts';
import { RTDN_SUBSCRIPTION_REVOKED, type PlaySubscriptionPurchaseV2, type PlaySubscriptionRow } from './play-types.ts';

export class PlayVerifyError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code = 'play_verify_error',
  ) {
    super(message);
    this.name = 'PlayVerifyError';
  }
}

export type MappedPlayPurchase = {
  productId: PlayProProductId;
  state: PlayMappedState;
  expiresAt: string | null;
  willRenew: boolean;
  entitlements: string[];
  obfuscatedAccountId: string | null;
  acknowledgementPending: boolean;
  linkedPurchaseToken: string | null;
  orderId: string | null;
  playState: string | null;
  purchase: PlaySubscriptionPurchaseV2;
};

export function requirePurchaseToken(value: unknown) {
  const token = typeof value === 'string' ? value.trim() : '';
  if (!token) {
    throw new PlayVerifyError('purchaseToken is required.', 400, 'missing_token');
  }
  return token;
}

export function assertPackageName(packageName: string | null | undefined, expected = PLAY_PACKAGE_NAME) {
  const value = String(packageName ?? '').trim();
  if (!value) return;
  if (value !== expected) {
    throw new PlayVerifyError('This purchase does not belong to Study Flow.', 400, 'invalid_package');
  }
}

export function assertObfuscatedAccountId(userId: string, obfuscatedAccountId: string | null | undefined) {
  const value = String(obfuscatedAccountId ?? '').trim();
  if (!value) {
    throw new PlayVerifyError(
      'This Google Play purchase is missing an account identifier. Paid access was not granted.',
      403,
      'missing_account',
    );
  }
  if (value !== userId) {
    throw new PlayVerifyError('This Google Play purchase belongs to a different Study Flow account.', 403, 'account_mismatch');
  }
}

function pickProLineItem(purchase: PlaySubscriptionPurchaseV2) {
  const items = (purchase.lineItems ?? []).filter((item) => isPlayProProductId(item.productId ?? ''));
  if (!items.length) {
    throw new PlayVerifyError('This Google Play product is not a Study Flow Pro subscription.', 400, 'invalid_product');
  }
  return [...items].sort((a, b) => Date.parse(b.expiryTime || '0') - Date.parse(a.expiryTime || '0'))[0];
}

function acknowledgementPending(value: string | number | null | undefined) {
  if (value === 0) return true;
  const text = String(value ?? '').toUpperCase();
  return !text || text.includes('PENDING');
}

export function mapVerifiedPurchase(
  purchase: PlaySubscriptionPurchaseV2,
  options: {
    claimedProductId?: string | null;
    forceRefunded?: boolean;
  } = {},
): MappedPlayPurchase {
  const lineItem = pickProLineItem(purchase);
  const productId = lineItem.productId as PlayProProductId;
  const claimed = typeof options.claimedProductId === 'string' ? options.claimedProductId.trim() : '';
  if (claimed && claimed !== productId) {
    throw new PlayVerifyError('The purchase token does not match the requested Pro product.', 400, 'product_mismatch');
  }

  const playState = purchase.subscriptionState ?? null;
  let state = subscriptionStatusFromPlayState(playState);
  if (options.forceRefunded) state = 'refunded';

  const expiresAt = lineItem.expiryTime ? new Date(lineItem.expiryTime).toISOString() : null;
  if (expiresAt && Number.isNaN(Date.parse(expiresAt))) {
    throw new PlayVerifyError('Google Play returned an invalid expiry time.', 502, 'invalid_expiry');
  }

  return {
    productId,
    state,
    expiresAt,
    willRenew: Boolean(lineItem.autoRenewingPlan?.autoRenewEnabled) && state !== 'cancelled' && state !== 'expired' && state !== 'refunded',
    entitlements: ['pro'],
    obfuscatedAccountId: purchase.externalAccountIdentifiers?.obfuscatedExternalAccountId?.trim() || null,
    acknowledgementPending: acknowledgementPending(purchase.acknowledgementState) && state !== 'pending',
    linkedPurchaseToken: purchase.linkedPurchaseToken?.trim() || null,
    orderId: purchase.latestOrderId?.trim() || null,
    playState,
    purchase,
  };
}

export function shouldForceRefunded(notificationType?: number | null, hasVoidedPurchase = false) {
  return hasVoidedPurchase || notificationType === RTDN_SUBSCRIPTION_REVOKED;
}

export function subscriptionWriteFromMapped(
  userId: string,
  purchaseToken: string,
  mapped: MappedPlayPurchase,
  now = new Date(),
): PlaySubscriptionRow {
  return {
    user_id: userId,
    provider: PLAY_BILLING_PROVIDER,
    entitlement_id: 'pro',
    entitlement_ids: mapped.entitlements,
    product_id: mapped.productId,
    state: mapped.state,
    expires_at: mapped.expiresAt,
    will_renew: mapped.willRenew,
    purchase_token: purchaseToken,
    order_id: mapped.orderId,
    linked_purchase_token: mapped.linkedPurchaseToken,
    play_state: mapped.playState,
    updated_at: now.toISOString(),
  };
}

export function clientSnapshotFromMapped(mapped: MappedPlayPurchase) {
  return snapshotFromEligibility({
    productId: mapped.productId,
    state: mapped.state,
    expiresAt: mapped.expiresAt,
  }, {
    willRenew: mapped.willRenew,
    entitlements: mapped.entitlements,
  });
}

export type PlaySubscriptionStore = {
  findByPurchaseToken(token: string): Promise<PlaySubscriptionRow | { user_id: string } | null>;
  findByUserId(userId: string): Promise<PlaySubscriptionRow | null>;
  upsert(row: PlaySubscriptionRow): Promise<void>;
};

export const PLAY_STATE_RANK: Record<string, number> = {
  none: 0,
  pending: 5,
  active: 10,
  ending: 15,
  cancelled: 20,
  failed: 30,
  expired: 40,
  refunded: 50,
};

export function playStateRank(state: string | null | undefined) {
  return PLAY_STATE_RANK[String(state || '')] ?? 0;
}

export function shouldReplaceSubscription(
  existing: PlaySubscriptionRow | null | undefined,
  incoming: PlaySubscriptionRow,
) {
  if (!existing) return true;
  if (
    existing.linked_purchase_token &&
    existing.linked_purchase_token === incoming.purchase_token &&
    existing.purchase_token !== incoming.purchase_token
  ) {
    return false;
  }
  if (incoming.linked_purchase_token && incoming.linked_purchase_token === existing.purchase_token) {
    return true;
  }

  const incomingExpiry = Date.parse(incoming.expires_at || '');
  const existingExpiry = Date.parse(existing.expires_at || '');
  const incomingMs = Number.isFinite(incomingExpiry) ? incomingExpiry : null;
  const existingMs = Number.isFinite(existingExpiry) ? existingExpiry : null;
  if (incomingMs != null && existingMs != null) {
    if (incomingMs > existingMs) return incoming.state !== 'pending';
    if (incomingMs < existingMs) return false;
  }

  return playStateRank(incoming.state) >= playStateRank(existing.state);
}

export async function assertTokenOwnership(
  store: PlaySubscriptionStore,
  userId: string,
  purchaseToken: string,
  linkedPurchaseToken: string | null,
) {
  const existing = await store.findByPurchaseToken(purchaseToken);
  if (existing && existing.user_id !== userId) {
    throw new PlayVerifyError('This Google Play purchase already belongs to another Study Flow account.', 403, 'token_in_use');
  }
  if (linkedPurchaseToken && linkedPurchaseToken !== purchaseToken) {
    const linked = await store.findByPurchaseToken(linkedPurchaseToken);
    if (linked && linked.user_id !== userId) {
      throw new PlayVerifyError('This Google Play purchase already belongs to another Study Flow account.', 403, 'linked_token_in_use');
    }
  }
}

export async function persistVerifiedPurchase(
  store: PlaySubscriptionStore,
  userId: string,
  purchaseToken: string,
  mapped: MappedPlayPurchase,
) {
  await assertTokenOwnership(store, userId, purchaseToken, mapped.linkedPurchaseToken);
  const incoming = subscriptionWriteFromMapped(userId, purchaseToken, mapped);
  const existing =
    (await store.findByUserId(userId)) ||
    ((await store.findByPurchaseToken(purchaseToken)) as PlaySubscriptionRow | null) ||
    (mapped.linkedPurchaseToken
      ? ((await store.findByPurchaseToken(mapped.linkedPurchaseToken)) as PlaySubscriptionRow | null)
      : null);
  if (!shouldReplaceSubscription(existing && 'purchase_token' in existing ? existing : null, incoming)) {
    return existing;
  }
  await store.upsert(incoming);
  return incoming;
}

export function rtdnUserId(
  obfuscatedAccountId: string | null,
  existingUserId: string | null,
) {
  return obfuscatedAccountId || existingUserId;
}
