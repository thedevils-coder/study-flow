const CODE_RE = /(?:^|[^\d-])(-?\d{1,2})(?:[^\d]|$)/;

export type BillingStage = 'configure' | 'login' | 'offerings' | 'products' | 'purchase' | 'restore';

export function purchaseErrorCode(error: unknown): string {
  if (!error || typeof error !== 'object') return '';
  const value = error as { code?: unknown; userInfo?: { readableErrorCode?: string } };
  if (typeof value.code === 'number' || typeof value.code === 'string') return String(value.code);
  if (typeof value.userInfo?.readableErrorCode === 'string') return value.userInfo.readableErrorCode;
  const message = error instanceof Error ? error.message : '';
  const match = message.match(/code[:\s]+(-?\d+)/i) || message.match(CODE_RE);
  return match?.[1] ?? '';
}

export function purchaseUnderlyingMessage(error: unknown) {
  if (!error || typeof error !== 'object') return '';
  const value = error as { underlyingErrorMessage?: unknown; userInfo?: { underlyingErrorMessage?: unknown } };
  const raw = value.underlyingErrorMessage ?? value.userInfo?.underlyingErrorMessage;
  return typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim().slice(0, 160) : '';
}

export function billingStage(error: unknown): BillingStage | '' {
  if (!error || typeof error !== 'object') return '';
  const stage = (error as { stage?: unknown }).stage;
  return stage === 'configure' ||
    stage === 'login' ||
    stage === 'offerings' ||
    stage === 'products' ||
    stage === 'purchase' ||
    stage === 'restore'
    ? stage
    : '';
}

export function attachBillingStage(error: unknown, stage: BillingStage) {
  if (error && typeof error === 'object') {
    (error as { stage?: BillingStage }).stage = stage;
  }
  return error;
}

/**
 * Play purchase errors currently surface through the existing Billing Library
 * wrapper. Code 11 / -11 is INVALID_CREDENTIALS from that wrapper, not a
 * Google Play BillingClient response code (those are -3..12 without -11).
 */
export function formatPurchaseError(error: unknown, fallback = 'Purchase did not complete.') {
  const code = purchaseErrorCode(error);
  const normalized = code.replace(/^-/, '');
  const stage = billingStage(error);
  const stageNote = stage ? ` Failed during ${stage}.` : '';
  if (normalized === '1') return 'The purchase was cancelled.';
  if (normalized === '2' || normalized === '10' || normalized === '35') {
    return `Google Play is temporarily unavailable. Check your connection and try again.${stageNote}`;
  }
  if (normalized === '3' || normalized === '19') {
    return `This Google Play account is not allowed to buy this subscription. Use a tester or purchaser account on this device.${stageNote}`;
  }
  if (normalized === '5') {
    return `This Pro plan is not available from Google Play on this account yet. Confirm the monthly and yearly products are active in Play Console.${stageNote}`;
  }
  if (normalized === '23') {
    return `Google Play Billing is not fully configured for this app yet. Check the Play Console app, product IDs, and the public Play Billing key.${stageNote}`;
  }
  if (normalized === '11') {
    return `Google Play could not start this subscription (error -11 / 11).${stageNote} The public Play Billing key, Play Console app, or store service account does not match com.prabhjotkaur.studyflow. Sign in to Play with a license tester and install from the testing track.`;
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
    return `${message}${code ? ` (${code})` : ''}${stageNote}`;
  }
  return `${fallback}${code ? ` (${code})` : ''}${stageNote}`;
}

export function isAndroidPlayBillingKey(apiKey: string) {
  return apiKey.trim().startsWith('goog_');
}
