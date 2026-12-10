import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { BRAND } from '@/constants/brand';
import { PRIVACY_SECTIONS, TERMS_SECTIONS } from '@/lib/legal-copy';
import { SUPPORT_EMAIL, supportMailto } from '@/lib/support';

const read = (relative: string) => readFileSync(path.resolve(__dirname, relative), 'utf8');

describe('legal pages and support contact', () => {
  it('uses the official support email in a mailto with a subject', () => {
    expect(SUPPORT_EMAIL).toBe('getstudyflow.support@gmail.com');
    expect(BRAND.supportEmail).toBe(SUPPORT_EMAIL);
    expect(supportMailto()).toBe('mailto:getstudyflow.support@gmail.com?subject=Study%20Flow%20Support');
  });

  it('exposes Privacy Policy, Terms, and Support from Profile and Settings', () => {
    const settings = read('../app/settings.tsx');
    const profile = read('../app/(tabs)/profile.tsx');
    for (const source of [settings, profile]) {
      expect(source).toMatch(/Privacy Policy/);
      expect(source).toMatch(/Terms & Conditions/);
      expect(source).toMatch(/supportMailto/);
      expect(source).toMatch(/doc: 'privacy'/);
      expect(source).toMatch(/doc: 'terms'/);
    }
  });

  it('covers real Study Flow data practices in the Privacy Policy', () => {
    const privacy = PRIVACY_SECTIONS.map((section) => `${section.heading} ${section.body}`).join('\n');
    expect(privacy).toMatch(/Supabase Auth/);
    expect(privacy).toMatch(/Leo/);
    expect(privacy).toMatch(/Gemini/);
    expect(privacy).toMatch(/AdMob/);
    expect(privacy).toMatch(/Google Play/);
    expect(privacy).not.toMatch(/purchase token/);
    expect(privacy).not.toMatch(/RevenueCat/);
    expect(privacy).toMatch(/Delete account/);
    expect(privacy).toMatch(/children under 13/i);
    expect(privacy).toContain(SUPPORT_EMAIL);
    expect(privacy).not.toMatch(/never (?:shared|share)/i);
    expect(privacy).not.toMatch(/end-to-end encrypted/i);
  });

  it('covers Leo accuracy, the free ads-supported app, and support in Terms', () => {
    const terms = TERMS_SECTIONS.map((section) => `${section.heading} ${section.body}`).join('\n');
    expect(terms).toMatch(/incomplete, outdated, or wrong/);
    expect(terms).toMatch(/20 successful AI generations/);
    expect(terms).toMatch(/does not sell in-app subscriptions/);
    expect(terms).toMatch(/responsible for checking important answers/);
    expect(terms).toContain(SUPPORT_EMAIL);
  });

  it('keeps website contact, privacy, and terms on the same support address', () => {
    for (const file of ['../website/contact.html', '../website/privacy.html', '../website/terms.html', '../website/account-deletion.html']) {
      const html = read(file);
      expect(html).toContain(SUPPORT_EMAIL);
      expect(html).toMatch(/mailto:getstudyflow\.support@gmail\.com\?subject=Study%20Flow%20Support/);
      expect(html).not.toMatch(/hello@getstudyflow\.in/);
    }
  });
});
