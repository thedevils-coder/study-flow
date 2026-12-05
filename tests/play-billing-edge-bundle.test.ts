import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = path.resolve(__dirname, '..');
const shared = path.join(root, 'supabase/functions/_shared');

const EDGE_MODULES = [
  'play-subscription.ts',
  'play-types.ts',
  'play-verify.ts',
  'play-rtdn.ts',
  'play-handlers.ts',
  'google-oidc.ts',
  'google-play-api.ts',
  'play-store.ts',
];

describe('Edge Function deploy bundling', () => {
  it('keeps Play billing modules inside supabase/functions so eszip can bundle them', () => {
    for (const file of EDGE_MODULES) {
      const source = readFileSync(path.join(shared, file), 'utf8');
      expect(source, file).not.toMatch(/from ['"]\.\.\/\.\.\/\.\.\/lib/);
      expect(source, file).not.toMatch(/from ['"]@\//);
    }
  });

  it('exports the canonical Pro helper from the Edge copy', () => {
    const source = readFileSync(path.join(shared, 'play-subscription.ts'), 'utf8');
    expect(source).toMatch(/export function isProEligible/);
    expect(source).toMatch(/studyflow_pro_monthly/);
    expect(source).not.toMatch(/^export \*/m);
  });

  it('protects purchase tokens and subscription writes in the Play Billing migration', () => {
    const sql = readFileSync(path.join(root, 'supabase/migrations/202612050001_google_play_billing.sql'), 'utf8');
    expect(sql).toMatch(/revoke select, insert, update, delete on table public\.subscriptions from authenticated/);
    expect(sql).toMatch(/grant select \(/);
    expect(sql).toMatch(/purchase_token/);
    expect(sql).not.toMatch(/grant select \([^)]*purchase_token/);
    expect(sql).toMatch(/upsert_play_subscription/);
    expect(sql).toMatch(/revoke all on function public\.upsert_play_subscription\(jsonb\) from public, anon, authenticated/);
    expect(sql).toMatch(/grant execute on function public\.upsert_play_subscription\(jsonb\) to service_role/);
  });
});
