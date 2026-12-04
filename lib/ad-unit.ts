export const GOOGLE_TEST_PUBLISHER_ID = '3940256099942544';

export function adUnitLooksConfigured(unitId: string | null | undefined) {
  return /^ca-app-pub-\d+[~/]\d+$/.test(String(unitId ?? '').trim());
}

export function isGoogleTestAdId(value: string | null | undefined) {
  return String(value || '').includes(GOOGLE_TEST_PUBLISHER_ID);
}
