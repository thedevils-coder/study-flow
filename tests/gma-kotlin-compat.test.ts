import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const {
  applyLibraryGradlePatch,
  applyRootGradlePatch,
  MARKER,
} = require('../plugins/withGoogleMobileAdsKotlinCompat.js') as {
  applyLibraryGradlePatch: (contents: string) => string;
  applyRootGradlePatch: (contents: string) => string;
  MARKER: string;
};

describe('Google Mobile Ads Kotlin metadata compatibility', () => {
  it('injects Invertase skip-metadata flag after kotlin-android in the library gradle', () => {
    const original = readFileSync(
      path.resolve(__dirname, '../node_modules/react-native-google-mobile-ads/android/build.gradle'),
      'utf8',
    );
    expect(original).toContain("implementation(\"com.google.android.gms:play-services-ads:${googleMobileAdsVersion}\")");
    expect(original).toMatch(/googleMobileAds": "25\.4\.0"|play-services-ads/);
    expect(original).not.toContain('-Xskip-metadata-version-check');

    const patched = applyLibraryGradlePatch(original);
    expect(patched).toContain('-Xskip-metadata-version-check');
    expect(patched).toContain(MARKER);
    expect(patched.indexOf("apply plugin: 'kotlin-android'")).toBeLessThan(
      patched.indexOf('-Xskip-metadata-version-check'),
    );
    expect(applyLibraryGradlePatch(patched)).toBe(patched);
  });

  it('adds a root Gradle fallback scoped to the Google Mobile Ads subproject', () => {
    const patched = applyRootGradlePatch('buildscript { }\n');
    expect(patched).toContain(MARKER);
    expect(patched).toContain("subproject.name.contains('react-native-google-mobile-ads')");
    expect(patched).toContain('-Xskip-metadata-version-check');
    expect(applyRootGradlePatch(patched)).toBe(patched);
  });

  it('keeps play-services-ads 25.4.0 and Kotlin 2.1.20 instead of changing those versions', () => {
    const adsPkg = JSON.parse(
      readFileSync(path.resolve(__dirname, '../node_modules/react-native-google-mobile-ads/package.json'), 'utf8'),
    ) as { version: string; sdkVersions: { android: { googleMobileAds: string } } };
    const rnToml = readFileSync(path.resolve(__dirname, '../node_modules/react-native/gradle/libs.versions.toml'), 'utf8');
    expect(adsPkg.version).toBe('16.5.0');
    expect(adsPkg.sdkVersions.android.googleMobileAds).toBe('25.4.0');
    expect(rnToml).toMatch(/kotlin\s*=\s*"2\.1\.20"/);
  });
});
