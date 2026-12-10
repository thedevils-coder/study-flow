import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (relative: string) => readFileSync(path.resolve(__dirname, relative), 'utf8');

describe('public billing and tester copy', () => {
  it('does not keep a subscription purchase screen or upgrade CTAs', () => {
    expect(existsSync(path.resolve(__dirname, '../app/subscription.tsx'))).toBe(false);
    const screens = [
      '../app/(tabs)/profile.tsx',
      '../app/(tabs)/progress.tsx',
      '../app/(tabs)/focus.tsx',
      '../app/settings.tsx',
      '../app/ai-meter.tsx',
      '../app/leo.tsx',
      '../app/schedule-maker.tsx',
    ];
    for (const file of screens) {
      const source = read(file);
      expect(source, file).not.toMatch(/Upgrade to Pro/i);
      expect(source, file).not.toMatch(/Go Pro/i);
      expect(source, file).not.toMatch(/router\.push\('\/subscription'\)/);
    }
  });

  it('does not show a tester login on welcome or sign-in', () => {
    const welcome = read('../app/(auth)/welcome.tsx');
    const signIn = read('../app/(auth)/sign-in.tsx');
    expect(welcome).not.toMatch(/TesterAccountButton/);
    expect(signIn).not.toMatch(/TesterAccountButton/);
    expect(welcome).not.toMatch(/Tester \/ Demo/i);
  });

  it('does not offer a profile photo upload in Settings or Profile', () => {
    const settings = read('../app/settings.tsx');
    const profile = read('../app/(tabs)/profile.tsx');
    expect(settings).not.toMatch(/pickAndUploadAvatar/);
    expect(settings).not.toMatch(/Change photo/);
    expect(settings).not.toMatch(/Add a photo/);
    expect(profile).not.toMatch(/pickAndUploadAvatar/);
    expect(profile).not.toMatch(/Change photo/);
  });

  it('keeps website pricing aligned with the free ads-supported app', () => {
    const pricing = read('../website/pricing.html');
    expect(pricing).toMatch(/FREE/);
    expect(pricing).toMatch(/20 AI generations/);
    expect(pricing).not.toMatch(/₹299\/month/);
    expect(pricing).not.toMatch(/₹2,500\/year/);
    expect(pricing).not.toMatch(/15-day/);
  });
});
