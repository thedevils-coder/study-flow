import { describe, expect, it } from 'vitest';

import { isProEligible, subscriptionStatusFromPlayState } from '@/lib/play-subscription';
import { applyPlayRtdn, syncPlayPurchase } from '@/lib/play-billing/play-handlers';
import type { PlaySubscriptionPurchaseV2, PlaySubscriptionRow } from '@/lib/play-billing/play-types';
import {
  PlayVerifyError,
  mapVerifiedPurchase,
  shouldReplaceSubscription,
  type PlaySubscriptionStore,
} from '@/lib/play-billing/play-verify';
import { rtdnAuth, signRtdnJwt, testJwks, RTDN_AUDIENCE, RTDN_SERVICE_ACCOUNT } from './helpers/rtdn-oidc';

const USER = '11111111-1111-1111-1111-111111111111';
const OTHER = '22222222-2222-2222-2222-222222222222';
const MONTHLY = 'studyflow_pro_monthly';
const YEARLY = 'studyflow_pro_yearly';
const FUTURE = '2099-01-01T00:00:00.000Z';
const PAST = '2020-01-01T00:00:00.000Z';

function playPurchase(overrides: Partial<PlaySubscriptionPurchaseV2> & { productId?: string } = {}): PlaySubscriptionPurchaseV2 {
  const productId = overrides.productId ?? MONTHLY;
  const { productId: _ignored, ...rest } = overrides;
  return {
    subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE',
    acknowledgementState: 'ACKNOWLEDGEMENT_STATE_PENDING',
    latestOrderId: 'GPA.1234',
    externalAccountIdentifiers: { obfuscatedExternalAccountId: USER },
    lineItems: [
      {
        productId,
        expiryTime: FUTURE,
        autoRenewingPlan: { autoRenewEnabled: true },
      },
    ],
    ...rest,
  };
}

function memoryStore(seed: PlaySubscriptionRow[] = []): PlaySubscriptionStore & { rows: PlaySubscriptionRow[] } {
  const rows = [...seed];
  return {
    rows,
    async findByPurchaseToken(token: string) {
      return rows.find((item) => item.purchase_token === token || item.linked_purchase_token === token) ?? null;
    },
    async findByUserId(userId: string) {
      return rows.find((item) => item.user_id === userId) ?? null;
    },
    async upsert(row: PlaySubscriptionRow) {
      const index = rows.findIndex((item) => item.user_id === row.user_id);
      if (index >= 0) rows[index] = row;
      else rows.push(row);
    },
  };
}

function ownedRow(overrides: Partial<PlaySubscriptionRow> = {}): PlaySubscriptionRow {
  return {
    user_id: USER,
    provider: 'google_play',
    entitlement_id: 'pro',
    entitlement_ids: ['pro'],
    product_id: MONTHLY,
    state: 'active',
    expires_at: FUTURE,
    will_renew: true,
    purchase_token: 'token-monthly',
    order_id: null,
    linked_purchase_token: null,
    play_state: 'SUBSCRIPTION_STATE_ACTIVE',
    updated_at: FUTURE,
    ...overrides,
  };
}

function playApi(purchase: PlaySubscriptionPurchaseV2 | Error) {
  return {
    async getSubscriptionPurchase() {
      if (purchase instanceof Error) throw purchase;
      return purchase;
    },
    async acknowledgeSubscription() {
      return;
    },
  };
}

describe('shared Pro eligibility', () => {
  it('grants Pro for active monthly and yearly Play products', () => {
    expect(isProEligible({ productId: MONTHLY, state: 'active', expiresAt: FUTURE })).toBe(true);
    expect(isProEligible({ productId: YEARLY, state: 'active', expiresAt: FUTURE })).toBe(true);
  });

  it('grants Pro during grace period and canceled-but-unexpired subscriptions', () => {
    expect(subscriptionStatusFromPlayState('SUBSCRIPTION_STATE_IN_GRACE_PERIOD')).toBe('active');
    expect(isProEligible({ productId: MONTHLY, state: 'active', expiresAt: FUTURE })).toBe(true);
    expect(isProEligible({ productId: MONTHLY, state: 'cancelled', expiresAt: FUTURE })).toBe(true);
  });

  it('does not grant Pro for pending, expired, hold, paused, or refunded subscriptions', () => {
    expect(isProEligible({ productId: MONTHLY, state: 'pending', expiresAt: FUTURE })).toBe(false);
    expect(isProEligible({ productId: MONTHLY, state: 'expired', expiresAt: PAST })).toBe(false);
    expect(isProEligible({ productId: MONTHLY, state: 'failed', expiresAt: FUTURE })).toBe(false);
    expect(isProEligible({ productId: MONTHLY, state: 'refunded', expiresAt: FUTURE })).toBe(false);
    expect(subscriptionStatusFromPlayState('SUBSCRIPTION_STATE_ON_HOLD')).toBe('failed');
    expect(subscriptionStatusFromPlayState('SUBSCRIPTION_STATE_PAUSED')).toBe('failed');
    expect(subscriptionStatusFromPlayState('SUBSCRIPTION_STATE_PENDING')).toBe('pending');
  });

  it('does not treat basic, premium, or an arbitrary entitlement as Pro', () => {
    expect(isProEligible({ productId: 'basic', state: 'active', expiresAt: FUTURE })).toBe(false);
    expect(isProEligible({ productId: 'premium', state: 'active', expiresAt: FUTURE })).toBe(false);
    expect(isProEligible({ productId: 'studyflow_basic_monthly', state: 'active', expiresAt: FUTURE })).toBe(false);
  });
});

describe('play-billing-sync verification', () => {
  it('stores a valid monthly Pro purchase after Google Play verification', async () => {
    const store = memoryStore();
    const result = await syncPlayPurchase({
      userId: USER,
      purchaseToken: 'token-monthly',
      claimedProductId: MONTHLY,
      play: playApi(playPurchase({ productId: MONTHLY })),
      store,
    });
    expect(result.ok).toBe(true);
    expect(result.subscription.plan).toBe('pro');
    expect(result.subscription.productId).toBe(MONTHLY);
    expect(store.rows[0]?.purchase_token).toBe('token-monthly');
    expect(store.rows[0]?.user_id).toBe(USER);
  });

  it('stores a valid yearly Pro purchase after Google Play verification', async () => {
    const result = await syncPlayPurchase({
      userId: USER,
      purchaseToken: 'token-yearly',
      claimedProductId: YEARLY,
      play: playApi(playPurchase({ productId: YEARLY })),
      store: memoryStore(),
    });
    expect(result.subscription.plan).toBe('pro');
    expect(result.subscription.productId).toBe(YEARLY);
  });

  it('rejects an invalid product ID', async () => {
    await expect(
      syncPlayPurchase({
        userId: USER,
        purchaseToken: 'token',
        play: playApi(playPurchase({ productId: 'studyflow_basic_monthly' })),
        store: memoryStore(),
      }),
    ).rejects.toMatchObject({ code: 'invalid_product', status: 400 });
  });

  it('rejects an invalid package name', async () => {
    await expect(
      syncPlayPurchase({
        userId: USER,
        purchaseToken: 'token',
        packageName: 'com.example.other',
        play: playApi(playPurchase()),
        store: memoryStore(),
      }),
    ).rejects.toMatchObject({ code: 'invalid_package', status: 400 });
  });

  it('rejects a missing purchase token', async () => {
    await expect(
      syncPlayPurchase({
        userId: USER,
        purchaseToken: '  ',
        play: playApi(playPurchase()),
        store: memoryStore(),
      }),
    ).rejects.toMatchObject({ code: 'missing_token', status: 400 });
  });

  it('rejects invalid Google Play verification', async () => {
    await expect(
      syncPlayPurchase({
        userId: USER,
        purchaseToken: 'bad-token',
        play: playApi(new PlayVerifyError('Google Play could not verify this purchase token.', 400, 'invalid_token')),
        store: memoryStore(),
      }),
    ).rejects.toMatchObject({ code: 'invalid_token', status: 400 });
  });

  it('rejects a mismatched account UUID', async () => {
    await expect(
      syncPlayPurchase({
        userId: USER,
        purchaseToken: 'token',
        play: playApi(
          playPurchase({
            externalAccountIdentifiers: { obfuscatedExternalAccountId: OTHER },
          }),
        ),
        store: memoryStore(),
      }),
    ).rejects.toMatchObject({ code: 'account_mismatch', status: 403 });
  });

  it('rejects a missing obfuscated account ID', async () => {
    await expect(
      syncPlayPurchase({
        userId: USER,
        purchaseToken: 'token',
        play: playApi(playPurchase({ externalAccountIdentifiers: {} })),
        store: memoryStore(),
      }),
    ).rejects.toMatchObject({ code: 'missing_account', status: 403 });
  });

  it('accepts a duplicate token for the same user', async () => {
    const store = memoryStore();
    const input = {
      userId: USER,
      purchaseToken: 'same-token',
      play: playApi(playPurchase()),
      store,
    };
    await syncPlayPurchase(input);
    const second = await syncPlayPurchase(input);
    expect(second.subscription.plan).toBe('pro');
    expect(store.rows).toHaveLength(1);
  });

  it('rejects a token that already belongs to another user', async () => {
    const store = memoryStore([
      {
        user_id: OTHER,
        provider: 'google_play',
        entitlement_id: 'pro',
        entitlement_ids: ['pro'],
        product_id: MONTHLY,
        state: 'active',
        expires_at: FUTURE,
        will_renew: true,
        purchase_token: 'stolen-token',
        order_id: null,
        linked_purchase_token: null,
        play_state: 'SUBSCRIPTION_STATE_ACTIVE',
        updated_at: FUTURE,
      },
    ]);
    await expect(
      syncPlayPurchase({
        userId: USER,
        purchaseToken: 'stolen-token',
        play: playApi(playPurchase()),
        store,
      }),
    ).rejects.toMatchObject({ code: 'token_in_use', status: 403 });
  });

  it('replaces a linked purchase token on the same account', async () => {
    const store = memoryStore([
      {
        user_id: USER,
        provider: 'google_play',
        entitlement_id: 'pro',
        entitlement_ids: ['pro'],
        product_id: MONTHLY,
        state: 'active',
        expires_at: FUTURE,
        will_renew: true,
        purchase_token: 'old-token',
        order_id: null,
        linked_purchase_token: null,
        play_state: 'SUBSCRIPTION_STATE_ACTIVE',
        updated_at: FUTURE,
      },
    ]);
    const result = await syncPlayPurchase({
      userId: USER,
      purchaseToken: 'new-token',
      play: playApi(playPurchase({ linkedPurchaseToken: 'old-token', productId: YEARLY })),
      store,
    });
    expect(result.subscription.productId).toBe(YEARLY);
    expect(store.rows).toHaveLength(1);
    expect(store.rows[0]?.purchase_token).toBe('new-token');
    expect(store.rows[0]?.linked_purchase_token).toBe('old-token');
  });

  it('does not grant Pro for a pending purchase', async () => {
    const result = await syncPlayPurchase({
      userId: USER,
      purchaseToken: 'pending-token',
      play: playApi(playPurchase({ subscriptionState: 'SUBSCRIPTION_STATE_PENDING' })),
      store: memoryStore(),
    });
    expect(result.subscription.plan).toBe('basic');
    expect(result.subscription.subscriptionStatus).toBe('pending');
  });
});

describe('Play lifecycle mapping', () => {
  it('maps grace period to grantable active', () => {
    const mapped = mapVerifiedPurchase(playPurchase({ subscriptionState: 'SUBSCRIPTION_STATE_IN_GRACE_PERIOD' }));
    expect(mapped.state).toBe('active');
    expect(isProEligible({ productId: mapped.productId, state: mapped.state, expiresAt: mapped.expiresAt })).toBe(true);
  });

  it('maps canceled unexpired to Pro and expired to Basic', () => {
    const canceled = mapVerifiedPurchase(playPurchase({ subscriptionState: 'SUBSCRIPTION_STATE_CANCELED' }));
    expect(canceled.state).toBe('cancelled');
    expect(isProEligible({ productId: canceled.productId, state: canceled.state, expiresAt: canceled.expiresAt })).toBe(true);

    const expired = mapVerifiedPurchase(
      playPurchase({
        subscriptionState: 'SUBSCRIPTION_STATE_EXPIRED',
        lineItems: [{ productId: MONTHLY, expiryTime: PAST, autoRenewingPlan: { autoRenewEnabled: false } }],
      }),
    );
    expect(expired.state).toBe('expired');
    expect(isProEligible({ productId: expired.productId, state: expired.state, expiresAt: expired.expiresAt })).toBe(false);
  });

  it('maps on-hold and paused to failed without Pro', () => {
    for (const state of ['SUBSCRIPTION_STATE_ON_HOLD', 'SUBSCRIPTION_STATE_PAUSED'] as const) {
      const mapped = mapVerifiedPurchase(playPurchase({ subscriptionState: state }));
      expect(mapped.state).toBe('failed');
      expect(isProEligible({ productId: mapped.productId, state: mapped.state, expiresAt: mapped.expiresAt })).toBe(false);
    }
  });

  it('maps refunds and revocations to refunded without Pro', () => {
    const mapped = mapVerifiedPurchase(playPurchase(), { forceRefunded: true });
    expect(mapped.state).toBe('refunded');
    expect(isProEligible({ productId: mapped.productId, state: mapped.state, expiresAt: mapped.expiresAt })).toBe(false);
  });
});

describe('play-billing-rtdn', () => {
  function encodeNotification(notification: object) {
    return {
      message: {
        data: Buffer.from(JSON.stringify(notification)).toString('base64'),
      },
    };
  }

  it('rejects missing OIDC configuration', async () => {
    await expect(
      applyPlayRtdn({
        auth: rtdnAuth({ serviceAccountEmail: '', audience: '' }),
        body: encodeNotification({ packageName: 'com.prabhjotkaur.studyflow' }),
        play: playApi(playPurchase()),
        store: memoryStore(),
      }),
    ).rejects.toMatchObject({ code: 'missing_auth_config', status: 401 });
  });

  it('rejects a missing OIDC bearer token', async () => {
    await expect(
      applyPlayRtdn({
        auth: rtdnAuth({ authorization: '' }),
        body: encodeNotification({ packageName: 'com.prabhjotkaur.studyflow' }),
        play: playApi(playPurchase()),
        store: memoryStore(),
      }),
    ).rejects.toMatchObject({ code: 'missing_token', status: 401 });
  });

  it('renews an active subscription from a verified Play payload', async () => {
    const store = memoryStore();
    const result = await applyPlayRtdn({
      auth: rtdnAuth(),
      body: encodeNotification({
        packageName: 'com.prabhjotkaur.studyflow',
        subscriptionNotification: { notificationType: 2, purchaseToken: 'renew-token' },
      }),
      play: playApi(playPurchase()),
      store,
    });
    expect(result.status).toBe(200);
    expect(store.rows[0]?.state).toBe('active');
    expect(isProEligible({
      productId: store.rows[0]?.product_id,
      state: store.rows[0]?.state,
      expiresAt: store.rows[0]?.expires_at,
    })).toBe(true);
  });

  it('applies cancellation without trusting the notification body alone', async () => {
    const store = memoryStore();
    await applyPlayRtdn({
      auth: rtdnAuth(),
      body: encodeNotification({
        packageName: 'com.prabhjotkaur.studyflow',
        subscriptionNotification: { notificationType: 3, purchaseToken: 'cancel-token' },
      }),
      play: playApi(playPurchase({ subscriptionState: 'SUBSCRIPTION_STATE_CANCELED' })),
      store,
    });
    expect(store.rows[0]?.state).toBe('cancelled');
    expect(store.rows[0]?.will_renew).toBe(false);
  });

  it('returns a retryable error when Google Play is temporarily unavailable', async () => {
    await expect(
      applyPlayRtdn({
        auth: rtdnAuth(),
        body: encodeNotification({
          packageName: 'com.prabhjotkaur.studyflow',
          subscriptionNotification: { notificationType: 2, purchaseToken: 'retry-token' },
        }),
        play: playApi(new PlayVerifyError('Google Play verification is temporarily unavailable.', 502, 'play_unavailable')),
        store: memoryStore(),
      }),
    ).rejects.toMatchObject({ status: 502, code: 'play_unavailable' });
  });

  it('does not let a stale RTDN overwrite a newer verified subscription', async () => {
    const store = memoryStore([
      ownedRow({
        purchase_token: 'new-token',
        product_id: YEARLY,
        expires_at: '2099-06-01T00:00:00.000Z',
        state: 'active',
      }),
    ]);
    await applyPlayRtdn({
      auth: rtdnAuth(),
      body: encodeNotification({
        packageName: 'com.prabhjotkaur.studyflow',
        subscriptionNotification: { notificationType: 3, purchaseToken: 'old-token' },
      }),
      play: playApi(
        playPurchase({
          subscriptionState: 'SUBSCRIPTION_STATE_EXPIRED',
          lineItems: [{ productId: MONTHLY, expiryTime: '2099-02-01T00:00:00.000Z' }],
        }),
      ),
      store,
    });
    expect(store.rows[0]?.purchase_token).toBe('new-token');
    expect(store.rows[0]?.product_id).toBe(YEARLY);
    expect(store.rows[0]?.state).toBe('active');
  });

  it('does not restore an old linked token over its replacement', async () => {
    const store = memoryStore([
      ownedRow({
        purchase_token: 'new-token',
        linked_purchase_token: 'old-token',
        product_id: YEARLY,
      }),
    ]);
    await applyPlayRtdn({
      auth: rtdnAuth(),
      body: encodeNotification({
        packageName: 'com.prabhjotkaur.studyflow',
        subscriptionNotification: { notificationType: 13, purchaseToken: 'old-token' },
      }),
      play: playApi(
        playPurchase({
          subscriptionState: 'SUBSCRIPTION_STATE_EXPIRED',
          lineItems: [{ productId: MONTHLY, expiryTime: PAST }],
        }),
      ),
      store,
    });
    expect(store.rows[0]?.purchase_token).toBe('new-token');
    expect(store.rows[0]?.product_id).toBe(YEARLY);
  });
});

describe('subscription freshness', () => {
  it('replaces a linked token and prefers later expiry / more terminal state', () => {
    const current = ownedRow();
    expect(
      shouldReplaceSubscription(current, ownedRow({
        purchase_token: 'new-token',
        linked_purchase_token: 'token-monthly',
        product_id: YEARLY,
      })),
    ).toBe(true);
    expect(
      shouldReplaceSubscription(
        ownedRow({ purchase_token: 'new-token', linked_purchase_token: 'old-token' }),
        ownedRow({ purchase_token: 'old-token', state: 'expired', expires_at: PAST }),
      ),
    ).toBe(false);
    expect(
      shouldReplaceSubscription(
        ownedRow({ state: 'active', expires_at: FUTURE }),
        ownedRow({ state: 'refunded', expires_at: FUTURE }),
      ),
    ).toBe(true);
    expect(
      shouldReplaceSubscription(
        ownedRow({ state: 'refunded', expires_at: FUTURE }),
        ownedRow({ state: 'active', expires_at: FUTURE }),
      ),
    ).toBe(false);
  });
});

describe('Play RTDN Google OIDC', () => {
  it('rejects an invalid signature', async () => {
    const token = signRtdnJwt();
    const [header, payload] = token.split('.');
    await expect(
      applyPlayRtdn({
        auth: rtdnAuth({ authorization: `Bearer ${header}.${payload}.dGFtcGVyZWQ` }),
        body: { message: { data: '' } },
        play: playApi(playPurchase()),
        store: memoryStore(),
      }),
    ).rejects.toMatchObject({ code: 'invalid_signature', status: 401 });
  });

  it('rejects the wrong issuer', async () => {
    await expect(
      applyPlayRtdn({
        auth: rtdnAuth({ authorization: `Bearer ${signRtdnJwt({ iss: 'https://evil.example' })}` }),
        body: { message: { data: '' } },
        play: playApi(playPurchase()),
        store: memoryStore(),
      }),
    ).rejects.toMatchObject({ code: 'wrong_issuer', status: 401 });
  });

  it('rejects the wrong audience', async () => {
    await expect(
      applyPlayRtdn({
        auth: rtdnAuth({
          authorization: `Bearer ${signRtdnJwt({ aud: 'https://other.example/functions/v1/play-billing-rtdn' })}`,
        }),
        body: { message: { data: '' } },
        play: playApi(playPurchase()),
        store: memoryStore(),
      }),
    ).rejects.toMatchObject({ code: 'wrong_audience', status: 401 });
  });

  it('rejects the wrong service account email', async () => {
    await expect(
      applyPlayRtdn({
        auth: rtdnAuth({
          authorization: `Bearer ${signRtdnJwt({ email: 'other@example.iam.gserviceaccount.com' })}`,
        }),
        body: { message: { data: '' } },
        play: playApi(playPurchase()),
        store: memoryStore(),
      }),
    ).rejects.toMatchObject({ code: 'wrong_service_account', status: 401 });
  });

  it('rejects an expired JWT', async () => {
    const now = Math.floor(Date.now() / 1000);
    await expect(
      applyPlayRtdn({
        auth: rtdnAuth({
          authorization: `Bearer ${signRtdnJwt({ iat: now - 7200, exp: now - 60 })}`,
          jwks: testJwks(),
        }),
        body: { message: { data: '' } },
        play: playApi(playPurchase()),
        store: memoryStore(),
      }),
    ).rejects.toMatchObject({ code: 'expired_token', status: 401 });
  });

  it('accepts a valid Google OIDC JWT for the configured service account and audience', async () => {
    const result = await applyPlayRtdn({
      auth: rtdnAuth({
        serviceAccountEmail: RTDN_SERVICE_ACCOUNT,
        audience: RTDN_AUDIENCE,
      }),
      body: { message: { data: '' } },
      play: playApi(playPurchase()),
      store: memoryStore(),
    });
    expect(result.status).toBe(200);
  });
});
