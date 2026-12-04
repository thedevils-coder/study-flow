import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  formatPurchaseError,
  isAndroidPlayBillingKey,
  purchaseErrorCode,
} from '@/lib/billing-errors';
import { findPackage, packagesFromOfferings } from '@/lib/billing-packages';
import { PRODUCT_IDS } from '@/lib/products';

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

  it('maps credentials error 11 / -11 without granting Pro', () => {
    expect(purchaseErrorCode({ code: '11' })).toBe('11');
    expect(purchaseErrorCode({ code: -11 })).toBe('-11');
    expect(formatPurchaseError({ code: '11', message: 'There was a credentials issue.' })).toMatch(/error -11 \/ 11/);
    expect(formatPurchaseError({ code: '-11' })).toMatch(/Google Play/);
    expect(isAndroidPlayBillingKey('goog_abc')).toBe(true);
    expect(isAndroidPlayBillingKey('appl_abc')).toBe(false);
    const subscriptions = readFileSync(path.join(root, 'services/subscriptions.ts'), 'utf8');
    expect(subscriptions).toMatch(/Purchases\.configure/);
    expect(subscriptions).toMatch(/Purchases\.logIn/);
    expect(formatPurchaseError({ code: '11', stage: 'offerings' })).toMatch(/offerings/);
    expect(subscriptions).toMatch(/purchasePackage/);
    expect(subscriptions).toMatch(/getProducts/);
    expect(subscriptions).toMatch(/purchaseStoreProduct/);
    expect(subscriptions).toMatch(/restorePurchases/);
    expect(subscriptions).not.toMatch(/BillingClient/);
    expect(subscriptions).not.toMatch(/react-native-iap/);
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
});
