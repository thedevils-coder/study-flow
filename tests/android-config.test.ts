import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

describe('Android Expo configuration', () => {
  const appJson = JSON.parse(readFileSync(path.resolve(__dirname, '../app.json'), 'utf8')) as {
    expo: {
      orientation?: string;
      android?: { softwareKeyboardLayoutMode?: string; edgeToEdgeEnabled?: boolean };
    };
  };
  const appConfig = readFileSync(path.resolve(__dirname, '../app.config.js'), 'utf8');
  const plugin = readFileSync(path.resolve(__dirname, '../plugins/withAndroidPlayCompatibility.js'), 'utf8');
  const repoKeepRules = readFileSync(path.resolve(__dirname, '../app.json'), 'utf8') + appConfig + plugin;

  it('enables edge-to-edge and keyboard resize without locking portrait', () => {
    expect(appJson.expo.orientation).toBe('default');
    expect(appJson.expo.android?.softwareKeyboardLayoutMode).toBe('resize');
    expect(appJson.expo.android?.edgeToEdgeEnabled).toBe(true);
    expect(appConfig).toMatch(/withAndroidPlayCompatibility/);
    expect(plugin).toMatch(/resizeableActivity/);
    expect(plugin).toMatch(/fullUser/);
    expect(plugin).toMatch(/adjustResize/);
  });

  it('does not invent ProGuard keep rules for RevenueCat or Google Mobile Ads', () => {
    expect(repoKeepRules).not.toMatch(/-keep class com\.revenuecat/);
    expect(repoKeepRules).not.toMatch(/-keep class com\.google\.android\.gms\.ads/);
    const adsProvider = readFileSync(path.resolve(__dirname, '../providers/ads-provider.tsx'), 'utf8');
    expect(adsProvider).toMatch(/AdEventType\.CLOSED/);
    expect(adsProvider).toMatch(/loadInterstitial/);
  });
});
