import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { formatDailyAiRemaining } from '@/lib/ai-usage';
import { DAILY_AI_LIMIT } from '@/lib/plans';

const root = path.resolve(__dirname, '..');

function collect(dir: string, acc: string[] = []) {
  if (!existsSync(dir)) return acc;
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry === 'dist' || entry === '.expo') continue;
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) {
      collect(full, acc);
      continue;
    }
    if (/\.(ts|tsx)$/.test(entry)) acc.push(full);
  }
  return acc;
}

describe('free ads-supported app', () => {
  it('formats remaining AI generations for the daily 20 limit', () => {
    expect(DAILY_AI_LIMIT).toBe(20);
    expect(formatDailyAiRemaining(15, 20)).toBe('15/20 remaining today');
    expect(formatDailyAiRemaining(0, 20)).toBe('0/20 remaining today');
  });

  it('does not keep upgrade, premium, or restore-purchase UI in app screens', () => {
    const files = collect(path.join(root, 'app'));
    const hits: string[] = [];
    for (const file of files) {
      const source = readFileSync(file, 'utf8');
      if (
        /Upgrade to Pro|Go Pro|Choose Pro|Restore purchases|router\.push\('\/subscription'\)/i.test(
          source,
        )
      ) {
        hits.push(path.relative(root, file));
      }
    }
    expect(hits).toEqual([]);
    expect(existsSync(path.join(root, 'app/subscription.tsx'))).toBe(false);
  });

  it('enforces the daily AI limit on the server, not only in local storage', () => {
    const source = readFileSync(path.join(root, 'supabase/functions/ai-generate/index.ts'), 'utf8');
    const migration = readFileSync(
      path.join(root, 'supabase/migrations/202612100001_free_app_ai_quota.sql'),
      'utf8',
    );
    expect(source).toMatch(/reserve_ai_generation_slot/);
    expect(source).not.toMatch(/AsyncStorage/);
    expect(source).toMatch(/rate_limited/);
    expect(migration).toMatch(/v_limit integer := 20/);
    expect(migration).toMatch(/p_plan is intentionally unused/);
    expect(migration).toMatch(/status = 'success'/);
    expect(migration).toMatch(/pg_advisory_xact_lock/);
  });

  it('keeps AdMob production env names and does not introduce rewarded bypasses', () => {
    const example = readFileSync(path.join(root, '.env.example'), 'utf8');
    expect(example).toMatch(/EXPO_PUBLIC_ADMOB_ANDROID_APP_ID/);
    expect(example).toMatch(/EXPO_PUBLIC_ADMOB_ANDROID_BANNER_UNIT_ID/);
    expect(example).toMatch(/EXPO_PUBLIC_ADMOB_ANDROID_INTERSTITIAL_UNIT_ID/);
    const appFiles = collect(path.join(root, 'app')).concat(collect(path.join(root, 'providers')));
    for (const file of appFiles) {
      const source = readFileSync(file, 'utf8');
      expect(source, path.relative(root, file)).not.toMatch(/RewardedAd/);
    }
  });
});
