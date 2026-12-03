const CODE_RE = /(?:^|[^\d-])(-?\d{1,2})(?:[^\d]|$)/;

export function purchaseErrorCode(error: unknown): string {
  if (!error || typeof error !== 'object') return '';
  const value = error as { code?: unknown; userInfo?: { readableErrorCode?: string } };
  if (typeof value.code === 'number' || typeof value.code === 'string') return String(value.code);
  if (typeof value.userInfo?.readableErrorCode === 'string') return value.userInfo.readableErrorCode;
  const message = error instanceof Error ? error.message : '';
  const match = message.match(/code[:\s]+(-?\d+)/i) || message.match(CODE_RE);
  return match?.[1] ?? '';
}

/**
 * Play purchase errors currently surface through the existing Billing Library
 * wrapper. Code 11 / -11 is INVALID_CREDENTIALS from that wrapper, not a
 * Google Play BillingClient response code (those are -3..12 without -11).
 */
export function formatPurchaseError(error: unknown, fallback = 'Purchase did not complete.') {
  const code = purchaseErrorCode(error);
  const normalized = code.replace(/^-/, '');
  if (normalized === '1') return 'The purchase was cancelled.';
  if (normalized === '2' || normalized === '10' || normalized === '35') {
    return 'Google Play is temporarily unavailable. Check your connection and try again.';
  }
  if (normalized === '3' || normalized === '19') {
    return 'This Google Play account is not allowed to buy this subscription. Use a tester or purchaser account on this device.';
  }
  if (normalized === '5') {
    return 'This Pro plan is not available from Google Play on this account yet. Confirm the monthly and yearly products are active in Play Console.';
  }
  if (normalized === '23') {
    return 'Google Play Billing is not fully configured for this app yet. Check the Play Console app, product IDs, and the public Play Billing key.';
  }
  if (normalized === '11') {
    return 'Google Play could not start this subscription (error -11 / 11). The Play Store account, app signing, or billing credentials do not match this package. Sign in to Play with a license tester, install the app from the testing track, and confirm the public Google Play Billing key for com.prabhjotkaur.studyflow.';
  }
  if (normalized === '6') return 'This subscription is already active. Use Restore purchases if Pro is missing.';
  if (error instanceof Error && /not available in this build/i.test(error.message)) {
    return error.message;
  }
  if (error instanceof Error && /not available yet/i.test(error.message)) {
    return 'This Pro plan is not available from Google Play on this account yet. Confirm the monthly and yearly products are active in Play Console.';
  }
  const message = error instanceof Error ? error.message.replace(/\s+/g, ' ').trim() : '';
  if (message && !/sk_live_|sk_test_|goog_|appl_/i.test(message)) {
    return `${message}${code ? ` (${code})` : ''}`;
  }
  return `${fallback}${code ? ` (${code})` : ''}`;
}

export function isAndroidPlayBillingKey(apiKey: string) {
  return apiKey.trim().startsWith('goog_');
}
