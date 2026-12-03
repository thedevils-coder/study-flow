import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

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
});
