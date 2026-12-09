import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  ANDROID_APPLICATION_ID,
  formatBillingDiagnostic,
  recordBillingError,
} from '@/lib/billing-diagnostics';
import {
  BillingFailure,
  formatPurchaseError,
  isAlreadyOwnedPurchase,
  isUserCancelledPurchase,
  purchaseErrorCode,
  toBillingFailure,
} from '@/lib/billing-errors';
import { getTier, planFromVerifiedPurchase } from '@/lib/entitlements';
import { offerTokenForSubscription } from '@/lib/play-offers';
import { PLAY_PRO_PRODUCT_IDS } from '@/lib/play-subscription';
import { PRODUCT_IDS } from '@/lib/products';
import type { UserSession } from '@/types';

/**
 * Play Console requires Google Play Billing Library 8.0.0+.
 * Study Flow gets Billing 9.1.0 from expo-iap 6.7.2 → openiap-google 4.4.1.
 */
const EXPO_IAP = '6.7.2';
const OPENIAP_GOOGLE = '4.4.1';

const session = (overrides: Partial<UserSession> = {}): UserSession => ({
  id: 'user',
  email: 'a@b.c',
  name: 'Student',
  role: 'user',
  plan: 'none',
  subscriptionStatus: 'none',
  entitlements: [],
  ...overrides,
});

describe('Google Play Billing Library 8+', () => {
  const root = path.resolve(__dirname, '..');
  const packageJson = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')) as {
    dependencies: Record<string, string>;
  };
  const expoIapPackage = JSON.parse(readFileSync(path.join(root, 'node_modules/expo-iap/package.json'), 'utf8')) as {
    version: string;
  };
  const openiapVersions = JSON.parse(
    readFileSync(path.join(root, 'node_modules/expo-iap/openiap-versions.json'), 'utf8'),
  ) as { google: string };
  const expoIapGradle = readFileSync(path.join(root, 'node_modules/expo-iap/android/build.gradle'), 'utf8');
  const pluginSources =
    readFileSync(path.join(root, 'app.config.js'), 'utf8') +
    readFileSync(path.join(root, 'plugins/withAndroidPlayCompatibility.js'), 'utf8') +
    readFileSync(path.join(root, 'plugins/withGoogleMobileAdsKotlinCompat.js'), 'utf8');
  const subscriptions = readFileSync(path.join(root, 'services/subscriptions.ts'), 'utf8');
  const appJson = JSON.parse(readFileSync(path.join(root, 'app.json'), 'utf8')) as {
    expo: { android?: { package?: string }; plugins?: unknown[] };
  };

  it('pins expo-iap 6.7.2 with OpenIAP Google 4.4.1 (Play Billing 9.1.0)', () => {
    expect(packageJson.dependencies['expo-iap']).toBe(EXPO_IAP);
    expect(expoIapPackage.version).toBe(EXPO_IAP);
    expect(openiapVersions.google).toBe(OPENIAP_GOOGLE);
    expect(packageJson.dependencies['react-native-purchases']).toBeUndefined();
  });

  it('does not force a Play Billing Library Gradle override', () => {
    expect(pluginSources).not.toMatch(/com\.android\.billingclient/);
    expect(pluginSources).not.toMatch(/resolutionStrategy/);
    expect(pluginSources).not.toMatch(/force\s*\(/);
    expect(expoIapGradle).not.toMatch(/com\.android\.billingclient:billing/);
    expect(expoIapGradle).toMatch(/openIapAddStoreDependencies/);
    expect(expoIapGradle).toMatch(/-Xskip-metadata-version-check/);
  });

  it('keeps the Play application id com.prabhjotkaur.studyflow', () => {
    expect(ANDROID_APPLICATION_ID).toBe('com.prabhjotkaur.studyflow');
    expect(appJson.expo.android?.package).toBe(ANDROID_APPLICATION_ID);
    expect(PLAY_PRO_PRODUCT_IDS).toEqual(['studyflow_pro_monthly', 'studyflow_pro_yearly']);
  });

  it('registers the expo-iap config plugin', () => {
    expect(appJson.expo.plugins).toContain('expo-iap');
  });

  it('purchases through expo-iap and server verification, not a custom BillingClient', () => {
    expect(subscriptions).toMatch(/initConnection/);
    expect(subscriptions).toMatch(/fetchProducts/);
    expect(subscriptions).toMatch(/requestPurchase/);
    expect(subscriptions).toMatch(/getAvailablePurchases/);
    expect(subscriptions).toMatch(/play-billing-sync/);
    expect(subscriptions).toMatch(/obfuscatedAccountId/);
    expect(subscriptions).toMatch(/finishTransaction/);
    expect(subscriptions).not.toMatch(/BillingClient/);
    expect(subscriptions).not.toMatch(/react-native-purchases/);
    expect(subscriptions).not.toMatch(/Purchases\.configure/);
  });

  it('preserves native error code and stage on purchase failures', () => {
    const native = {
      code: 'item-unavailable',
      message: 'Product not found',
    };
    const purchaseFailure = toBillingFailure(native, 'purchase');
    expect(purchaseFailure).toBeInstanceOf(BillingFailure);
    expect(purchaseFailure.code).toBe('item-unavailable');
    expect(purchaseFailure.stage).toBe('purchase');
    expect(formatPurchaseError(purchaseFailure)).toMatch(/products|Play Console|item-unavailable/i);
    expect(isUserCancelledPurchase({ code: 'user-cancelled' })).toBe(true);
    expect(isAlreadyOwnedPurchase({ code: 'already-owned' })).toBe(true);
    expect(purchaseErrorCode({ code: '7' })).toBe('7');
  });

  it('shows in-app Play billing diagnostics on the subscription screen', () => {
    const screen = readFileSync(path.join(root, 'app/subscription.tsx'), 'utf8');
    expect(screen).toMatch(/formatBillingDiagnostic/);
    expect(screen).toMatch(/selectable/);
    expect(screen).toMatch(/listStoreSubscriptionProducts/);
  });

  it('selects a Google Play offer token for the Pro SKU', () => {
    expect(
      offerTokenForSubscription(
        {
          id: PRODUCT_IDS.proMonthly,
          subscriptionOffers: [{ id: PRODUCT_IDS.proMonthly, offerTokenAndroid: 'offer-1' }],
        },
        PRODUCT_IDS.proMonthly,
      ),
    ).toBe('offer-1');
    expect(
      offerTokenForSubscription(
        {
          id: PRODUCT_IDS.proMonthly,
          subscriptionOffers: [
            { id: 'trial', offerTokenAndroid: 'promo' },
            { id: undefined, offerTokenAndroid: 'base-plan' },
          ],
        },
        PRODUCT_IDS.proMonthly,
      ),
    ).toBe('base-plan');
    expect(offerTokenForSubscription({ id: PRODUCT_IDS.proMonthly, subscriptionOffers: [] }, PRODUCT_IDS.proMonthly)).toBeNull();
  });

  it('does not request a purchase without an offer token or blame a missing base plan', () => {
    expect(subscriptions).not.toMatch(/Create a base plan/);
    expect(subscriptions).toMatch(/inspectPlayOffers/);
    expect(subscriptions).toMatch(/missingOfferTokenMessage/);
    expect(subscriptions).toMatch(/type: 'subs'/);
    const purchaseFn = subscriptions.slice(
      subscriptions.indexOf('export async function purchaseProduct'),
      subscriptions.indexOf('export async function restorePurchases'),
    );
    const offerGuard = purchaseFn.indexOf('if (!offerToken)');
    const request = purchaseFn.indexOf('requestPurchase');
    expect(offerGuard).toBeGreaterThan(0);
    expect(request).toBeGreaterThan(offerGuard);
    expect(purchaseFn.indexOf('Create a base plan')).toBe(-1);
  });

  it('verifies then finishes purchases and restores only Pro SKUs', () => {
    const verifyIndex = subscriptions.indexOf('syncVerifiedPurchase');
    const finishIndex = subscriptions.indexOf('finishIfNeeded');
    expect(verifyIndex).toBeGreaterThan(0);
    expect(finishIndex).toBeGreaterThan(verifyIndex);
    expect(subscriptions).toMatch(/PLAY_PRO_PRODUCT_IDS\.includes/);
    expect(subscriptions).toMatch(/purchaseState === 'pending'/);
    expect(subscriptions).toMatch(/immediate\.purchaseToken/);
  });
});

describe('verified Pro entitlement', () => {
  it('does not treat entitlement basic as Pro without a paid Play product', () => {
    expect(planFromVerifiedPurchase({ productId: undefined, state: 'active' })).toBe('basic');
    expect(
      getTier(session({ plan: 'basic', subscriptionStatus: 'active', entitlements: ['basic'] })),
    ).toBe('basic');
  });

  it('grants Pro only for a verified paid Play product in a grantable state', () => {
    expect(
      planFromVerifiedPurchase({
        productId: PRODUCT_IDS.proMonthly,
        state: 'active',
        expiresAt: '2099-01-01T00:00:00.000Z',
      }),
    ).toBe('pro');
    expect(
      getTier(
        session({
          plan: 'basic',
          subscriptionStatus: 'active',
          entitlements: ['basic'],
          productId: PRODUCT_IDS.proYearly,
          expiresAt: '2099-01-01T00:00:00.000Z',
        }),
      ),
    ).toBe('pro');
  });

  it('does not grant Pro from an inactive or unpaid row', () => {
    expect(
      getTier(
        session({
          plan: 'basic',
          subscriptionStatus: 'expired',
          entitlements: ['pro'],
          productId: PRODUCT_IDS.proMonthly,
          expiresAt: '2020-01-01T00:00:00.000Z',
        }),
      ),
    ).toBe('basic');
  });
});

describe('in-app billing diagnostics', () => {
  it('records stage and code without secrets', () => {
    const snapshot = recordBillingError(
      'purchase',
      {
        code: 'item-unavailable',
        message: 'Product missing goog_live_secret_key',
        underlyingErrorMessage: 'Invalid API Key appl_other',
      },
      { configured: false },
    );
    const text = formatBillingDiagnostic(snapshot);
    expect(text).toMatch(/stage: purchase/);
    expect(text).toMatch(/item-unavailable/);
    expect(text).toMatch(/com\.prabhjotkaur\.studyflow/);
    expect(text).not.toMatch(/goog_live_secret_key/);
    expect(text).not.toMatch(/appl_other/);
    expect(text).toMatch(/never includes API keys or offer tokens/);
  });
});
