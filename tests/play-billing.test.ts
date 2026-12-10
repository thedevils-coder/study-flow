import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = path.resolve(__dirname, '..');
const read = (relative: string) => readFileSync(path.join(root, relative), 'utf8');

describe('client Play Billing removal', () => {
  it('does not ship expo-iap or a subscription purchase screen', () => {
    const packageJson = JSON.parse(read('package.json')) as { dependencies: Record<string, string> };
    const appJson = JSON.parse(read('app.json')) as { expo: { plugins: unknown[] } };
    expect(packageJson.dependencies['expo-iap']).toBeUndefined();
    expect(packageJson.dependencies['react-native-purchases']).toBeUndefined();
    expect(JSON.stringify(appJson.expo.plugins)).not.toMatch(/expo-iap/);
    expect(existsSync(path.join(root, 'app/subscription.tsx'))).toBe(false);
    expect(existsSync(path.join(root, 'services/subscriptions.ts'))).toBe(false);
    expect(existsSync(path.join(root, 'lib/play-offers.ts'))).toBe(false);
    expect(existsSync(path.join(root, 'lib/billing-errors.ts'))).toBe(false);
  });

  it('does not keep purchase or restore APIs on AuthProvider', () => {
    const auth = read('providers/auth-provider.tsx');
    expect(auth).not.toMatch(/purchaseProduct/);
    expect(auth).not.toMatch(/restorePurchases/);
    expect(auth).not.toMatch(/configurePurchases/);
    expect(auth).not.toMatch(/refreshSubscription/);
  });

  it('keeps unused Play Billing edge functions and tables in the repo', () => {
    expect(existsSync(path.join(root, 'supabase/functions/play-billing-sync/index.ts'))).toBe(true);
    expect(existsSync(path.join(root, 'supabase/functions/play-billing-rtdn/index.ts'))).toBe(true);
    expect(existsSync(path.join(root, 'supabase/migrations/202612050001_google_play_billing.sql'))).toBe(true);
  });
});
