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
  isAndroidPlayBillingKey,
  isInvalidCredentialsError,
  playBillingKeyKind,
  purchaseErrorCode,
  toBillingFailure,
} from '@/lib/billing-errors';
import { findPackage, googlePlaySubscriptionOption, packagesFromOfferings } from '@/lib/billing-packages';
import { getTier, planFromVerifiedPurchase } from '@/lib/entitlements';
import { subscriptionFromCustomerInfo } from '@/lib/billing-customer';
import { PRODUCT_IDS } from '@/lib/products';
import type { UserSession } from '@/types';

/**
 * Play Console requires Google Play Billing Library 8.0.0+.
 * Study Flow must get that version from RevenueCat, not a Gradle force override.
 *
 * Proven Maven chain for react-native-purchases 9.15.3:
 *   purchases-hybrid-common:17.55.2
 *     -> com.revenuecat.purchases:purchases:9.29.0
 *       -> com.android.billingclient:billing:8.0.0
 */
const HYBRID_COMMON = '17.55.2';
const RN_PURCHASES = '9.15.3';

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

describe('Google Play Billing Library 8', () => {
  const root = path.resolve(__dirname, '..');
  const packageJson = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')) as {
    dependencies: Record<string, string>;
  };
  const purchasesGradle = readFileSync(
    path.join(root, 'node_modules/react-native-purchases/android/build.gradle'),
    'utf8',
  );
  const purchasesPackage = JSON.parse(
    readFileSync(path.join(root, 'node_modules/react-native-purchases/package.json'), 'utf8'),
  ) as { version: string };
  const pluginSources =
    readFileSync(path.join(root, 'app.config.js'), 'utf8') +
    readFileSync(path.join(root, 'plugins/withAndroidPlayCompatibility.js'), 'utf8') +
    readFileSync(path.join(root, 'plugins/withGoogleMobileAdsKotlinCompat.js'), 'utf8');
  const subscriptions = readFileSync(path.join(root, 'services/subscriptions.ts'), 'utf8');
  const appJson = JSON.parse(readFileSync(path.join(root, 'app.json'), 'utf8')) as {
    expo: { android?: { package?: string } };
  };

  it('pins RevenueCat React Native SDK 9.15.3', () => {
    expect(packageJson.dependencies['react-native-purchases']).toBe(RN_PURCHASES);
    expect(purchasesPackage.version).toBe(RN_PURCHASES);
  });

  it('pulls purchases-hybrid-common 17.55.2 from the RevenueCat Android module', () => {
    expect(purchasesGradle).toMatch(
      new RegExp(`implementation ['"]com\\.revenuecat\\.purchases:purchases-hybrid-common:${HYBRID_COMMON}['"]`),
    );
    expect(purchasesGradle).not.toMatch(/com\.android\.billingclient:billing/);
  });

  it('does not force a Play Billing Library Gradle override', () => {
    expect(pluginSources).not.toMatch(/com\.android\.billingclient/);
    expect(pluginSources).not.toMatch(/resolutionStrategy/);
    expect(pluginSources).not.toMatch(/force\s*\(/);
  });

  it('keeps the Play application id com.prabhjotkaur.studyflow', () => {
    expect(ANDROID_APPLICATION_ID).toBe('com.prabhjotkaur.studyflow');
    expect(appJson.expo.android?.package).toBe(ANDROID_APPLICATION_ID);
  });

  it('maps credentials error 11 / -11 without granting Pro', () => {
    expect(purchaseErrorCode({ code: '11' })).toBe('11');
    expect(purchaseErrorCode({ code: -11 })).toBe('-11');
    expect(isInvalidCredentialsError({ code: '11' })).toBe(true);
    expect(isInvalidCredentialsError({ code: -11 })).toBe(true);
    expect(isInvalidCredentialsError({ code: '5' })).toBe(false);
    expect(formatPurchaseError({ code: '11', message: 'There was a credentials issue.' })).toMatch(/error -11 \/ 11/);
    expect(formatPurchaseError({ code: '-11' })).toMatch(/Google Play/);
    expect(isAndroidPlayBillingKey('goog_abc')).toBe(true);
    expect(isAndroidPlayBillingKey('appl_abc')).toBe(false);
    expect(playBillingKeyKind('appl_abc')).toBe('appl');
    expect(playBillingKeyKind('test_abc')).toBe('test');
    expect(playBillingKeyKind('')).toBe('missing');
    expect(subscriptions).toMatch(/Purchases\.configure/);
    expect(subscriptions).toMatch(/Purchases\.logIn/);
    expect(subscriptions).toMatch(/Purchases\.isConfigured/);
    expect(formatPurchaseError({ code: '11', stage: 'offerings' })).toMatch(/offerings/);
    expect(formatPurchaseError({ code: '11', stage: 'login' })).toMatch(/login/);
    expect(subscriptions).toMatch(/purchasePackage/);
    expect(subscriptions).toMatch(/getProducts/);
    expect(subscriptions).toMatch(/PRODUCT_CATEGORY\.SUBSCRIPTION/);
    expect(subscriptions).toMatch(/purchaseSubscriptionOption/);
    expect(subscriptions).toMatch(/purchaseStoreProduct/);
    expect(subscriptions).toMatch(/restorePurchases/);
    expect(subscriptions).not.toMatch(/BillingClient/);
    expect(subscriptions).not.toMatch(/react-native-iap/);
  });

  it('preserves native error code, readable code, and stage on purchase failures', () => {
    const native = {
      code: '11',
      message: 'There was a credentials issue.',
      underlyingErrorMessage: 'Invalid API Key',
      userInfo: { readableErrorCode: 'INVALID_CREDENTIALS' },
    };
    const purchaseFailure = toBillingFailure(native, 'purchase');
    expect(purchaseFailure).toBeInstanceOf(BillingFailure);
    expect(purchaseFailure.code).toBe('11');
    expect(purchaseFailure.stage).toBe('purchase');
    expect(purchaseFailure.readable).toBe('INVALID_CREDENTIALS');
    expect(purchaseFailure.underlying).toMatch(/Invalid API Key/);
    expect(purchaseFailure.message).toMatch(/Failed during purchase/);
    expect(purchaseFailure.message).toMatch(/INVALID_CREDENTIALS/);

    const productFailure = toBillingFailure({ code: '5', message: 'Product not found' }, 'products');
    expect(productFailure.stage).toBe('products');
    expect(productFailure.code).toBe('5');
    expect(formatPurchaseError(productFailure)).toMatch(/products/);
  });

  it('shows in-app Play billing diagnostics on the subscription screen', () => {
    const screen = readFileSync(path.join(root, 'app/subscription.tsx'), 'utf8');
    expect(screen).toMatch(/formatBillingDiagnostic/);
    expect(screen).toMatch(/selectable/);
  });

  it('does not label purchaseStoreProduct failures as the products stage', () => {
    expect(subscriptions).toMatch(/rethrowPurchase\(error, 'products'\)/);
    expect(subscriptions).toMatch(/rethrowPurchase\(error, 'purchase'\)/);
    expect(subscriptions).not.toMatch(/purchaseErrorCode\(error\) \? 'products' : 'purchase'/);
  });

  it('rejects a non-Google Android public SDK key as credentials error 11', () => {
    expect(pluginSources).toMatch(/androidPlayKey\.startsWith\('goog_'\)/);
    expect(subscriptions).toMatch(/isAndroidPlayBillingKey\(apiKey\)/);
    const failure = toBillingFailure(
      new BillingFailure({
        message: 'wrong key kind',
        code: '11',
        stage: 'configure',
        readable: 'INVALID_CREDENTIALS',
      }),
      'configure',
    );
    expect(failure.stage).toBe('configure');
    expect(formatPurchaseError(failure)).toMatch(/Failed during configure/);
  });

  it('finds monthly and yearly products across current and extra offerings', () => {
    const pkg = (identifier: string, productId: string) =>
      ({ identifier, product: { identifier: productId } }) as never;
    const offerings = {
      current: { availablePackages: [pkg('$rc_monthly', PRODUCT_IDS.proMonthly)] },
      all: {
        default: { availablePackages: [pkg('$rc_monthly', PRODUCT_IDS.proMonthly)] },
        yearly: { availablePackages: [pkg('$rc_annual', PRODUCT_IDS.proYearly)] },
      },
    } as never;
    const packages = packagesFromOfferings(offerings);
    expect(findPackage(packages, PRODUCT_IDS.proMonthly)?.product.identifier).toBe(PRODUCT_IDS.proMonthly);
    expect(findPackage(packages, PRODUCT_IDS.proYearly)?.product.identifier).toBe(PRODUCT_IDS.proYearly);
  });

  it('uses the Google Play default subscription option when present', () => {
    const option = { id: 'monthly-base' };
    expect(
      googlePlaySubscriptionOption({
        defaultOption: option,
        subscriptionOptions: [{ id: 'other' }],
      } as never)?.id,
    ).toBe('monthly-base');
    expect(googlePlaySubscriptionOption({ defaultOption: null, subscriptionOptions: [option] } as never)?.id).toBe(
      'monthly-base',
    );
    expect(googlePlaySubscriptionOption({ defaultOption: null, subscriptionOptions: [] } as never)).toBeNull();
  });
});

describe('verified Pro entitlement', () => {
  it('does not treat entitlement basic as Pro without a paid Play product', () => {
    expect(planFromVerifiedPurchase({ entitlements: ['basic'] })).toBe('basic');
    expect(
      getTier(session({ plan: 'basic', subscriptionStatus: 'active', entitlements: ['basic'] })),
    ).toBe('basic');
  });

  it('grants Pro when customer info has a paid Play product on entitlement basic', () => {
    expect(
      planFromVerifiedPurchase({
        entitlements: ['basic'],
        productId: PRODUCT_IDS.proMonthly,
      }),
    ).toBe('pro');
    expect(
      getTier(
        session({
          plan: 'basic',
          subscriptionStatus: 'active',
          entitlements: ['basic'],
          productId: PRODUCT_IDS.proYearly,
        }),
      ),
    ).toBe('pro');

    const snapshot = subscriptionFromCustomerInfo({
      entitlements: {
        active: {
          basic: {
            identifier: 'basic',
            productIdentifier: PRODUCT_IDS.proMonthly,
            willRenew: true,
            expirationDate: '2099-01-01T00:00:00.000Z',
          },
        },
      },
    });
    expect(snapshot.plan).toBe('pro');
    expect(snapshot.productId).toBe(PRODUCT_IDS.proMonthly);
    expect(snapshot.entitlements).toEqual(['basic']);
  });

  it('does not grant Pro from an inactive or unpaid row', () => {
    expect(
      getTier(
        session({
          plan: 'basic',
          subscriptionStatus: 'expired',
          entitlements: ['basic'],
          productId: PRODUCT_IDS.proMonthly,
        }),
      ),
    ).toBe('basic');
    const snapshot = subscriptionFromCustomerInfo({
      entitlements: { active: {} },
    });
    expect(snapshot.plan).toBe('none');
  });
});

describe('in-app billing diagnostics', () => {
  it('records stage and code without API keys', () => {
    const snapshot = recordBillingError(
      'purchase',
      {
        code: '11',
        message: 'There was a credentials issue. goog_live_secret_key',
        underlyingErrorMessage: 'Invalid API Key appl_other',
        userInfo: { readableErrorCode: 'INVALID_CREDENTIALS' },
      },
      { configured: false, androidKeyKind: 'appl' },
    );
    const text = formatBillingDiagnostic(snapshot);
    expect(text).toMatch(/stage: purchase/);
    expect(text).toMatch(/11/);
    expect(text).toMatch(/INVALID_CREDENTIALS/);
    expect(text).toMatch(/com\.prabhjotkaur\.studyflow/);
    expect(text).not.toMatch(/goog_live_secret_key/);
    expect(text).not.toMatch(/appl_other/);
    expect(text).toMatch(/goog_\[redacted\]|appl_\[redacted\]|Invalid API Key/);
  });
});
