const CODE_RE = /(?:^|[^\d-])(-?\d{1,2})(?:[^\d]|$)/;

export type BillingStage = 'configure' | 'login' | 'offerings' | 'products' | 'purchase' | 'restore';

export type PlayBillingKeyKind = 'goog' | 'appl' | 'test' | 'missing' | 'other';

export class BillingFailure extends Error {
  readonly code: string;
  readonly stage: BillingStage;
  readonly underlying: string;
  readonly readable: string;
  readonly originalMessage: string;

  constructor(input: {
    message: string;
    code?: string;
    stage: BillingStage;
    underlying?: string;
    readable?: string;
    originalMessage?: string;
  }) {
    super(input.message);
    this.name = 'BillingFailure';
    this.code = input.code ?? '';
    this.stage = input.stage;
    this.underlying = input.underlying ?? '';
    this.readable = input.readable ?? '';
    this.originalMessage = input.originalMessage ?? '';
  }
}

export function purchaseErrorCode(error: unknown): string {
  if (!error || typeof error !== 'object') return '';
  const value = error as { code?: unknown; userInfo?: { readableErrorCode?: string } };
  if (typeof value.code === 'number' || typeof value.code === 'string') return String(value.code);
  if (typeof value.userInfo?.readableErrorCode === 'string') return value.userInfo.readableErrorCode;
  const message = error instanceof Error ? error.message : '';
  const match = message.match(/code[:\s]+(-?\d+)/i) || message.match(CODE_RE);
  return match?.[1] ?? '';
}

export function purchaseReadableCode(error: unknown) {
  if (!error || typeof error !== 'object') return '';
  const value = error as {
    readableErrorCode?: unknown;
    userInfo?: { readableErrorCode?: unknown };
  };
  const raw = value.readableErrorCode ?? value.userInfo?.readableErrorCode;
  return typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim() : '';
}

export function purchaseUnderlyingMessage(error: unknown) {
  if (!error || typeof error !== 'object') return '';
  const value = error as { underlyingErrorMessage?: unknown; userInfo?: { underlyingErrorMessage?: unknown } };
  const raw = value.underlyingErrorMessage ?? value.userInfo?.underlyingErrorMessage;
  return typeof raw === 'string' ? valueToSafeBillingText(raw) : '';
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

export function playBillingKeyKind(apiKey: string | null | undefined): PlayBillingKeyKind {
  const value = String(apiKey ?? '').trim();
  if (!value) return 'missing';
  if (value.startsWith('goog_')) return 'goog';
  if (value.startsWith('appl_')) return 'appl';
  if (value.startsWith('test_')) return 'test';
  return 'other';
}

export function isAndroidPlayBillingKey(apiKey: string) {
  return playBillingKeyKind(apiKey) === 'goog';
}

export function isInvalidCredentialsError(error: unknown) {
  const code = purchaseErrorCode(error).replace(/^-/, '');
  const readable = purchaseReadableCode(error);
  return code === '11' || /INVALID_CREDENTIALS/i.test(readable);
}

export function valueToSafeBillingText(value: string) {
  return value
    .replace(/goog_[A-Za-z0-9_-]+/gi, 'goog_[redacted]')
    .replace(/appl_[A-Za-z0-9_-]+/gi, 'appl_[redacted]')
    .replace(/test_[A-Za-z0-9_-]+/gi, 'test_[redacted]')
    .replace(/sk_(live|test)_[A-Za-z0-9_-]+/gi, '[redacted]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180);
}

function originalPurchaseMessage(error: unknown) {
  if (error instanceof BillingFailure && error.originalMessage) return error.originalMessage;
  if (error instanceof Error) return valueToSafeBillingText(error.message);
  return '';
}

/**
 * Play purchase errors currently surface through RevenueCat.
 * Code 11 / -11 is INVALID_CREDENTIALS from that SDK, not a
 * Google Play BillingClient response code (those are -3..12 without -11).
 */
export function formatPurchaseError(error: unknown, fallback = 'Purchase did not complete.') {
  const code = purchaseErrorCode(error);
  const normalized = code.replace(/^-/, '');
  const stage = billingStage(error);
  const stageNote = stage ? ` Failed during ${stage}.` : '';
  const readable = purchaseReadableCode(error);
  const underlying = purchaseUnderlyingMessage(error);
  const original = originalPurchaseMessage(error);
  const detail = [readable, underlying || original]
    .filter(Boolean)
    .filter((item, index, list) => list.indexOf(item) === index)
    .join(': ');
  const detailNote = detail && !/sk_live_|sk_test_|goog_|appl_/i.test(detail) ? ` ${detail}` : '';

  if (normalized === '1') return 'The purchase was cancelled.';
  if (normalized === '2' || normalized === '10' || normalized === '35') {
    return `Google Play is temporarily unavailable. Check your connection and try again.${stageNote}${detailNote}`;
  }
  if (normalized === '3' || normalized === '19') {
    return `This Google Play account is not allowed to buy this subscription. Use a tester or purchaser account on this device.${stageNote}${detailNote}`;
  }
  if (normalized === '5') {
    return `This Pro plan is not available from Google Play on this account yet. Confirm the monthly and yearly products are active in Play Console.${stageNote}${detailNote}`;
  }
  if (normalized === '23') {
    return `Google Play Billing is not fully configured for this app yet. Check the Play Console app, product IDs, and the public Play Billing key.${stageNote}${detailNote}`;
  }
  if (normalized === '11') {
    return `Google Play could not start this subscription (error -11 / 11).${stageNote} The public Play Billing key, Play Console app, or store service account does not match com.prabhjotkaur.studyflow. Sign in to Play with a license tester and install from the testing track.${detailNote}`;
  }
  if (normalized === '6') return 'This subscription is already active. Use Restore purchases if Pro is missing.';
  if (error instanceof Error && /not available in this build/i.test(error.message)) {
    return error.message;
  }
  if (error instanceof Error && /not available yet/i.test(error.message)) {
    return 'This Pro plan is not available from Google Play on this account yet. Confirm the monthly and yearly products are active in Play Console.';
  }
  const message = error instanceof Error ? valueToSafeBillingText(error.message) : '';
  if (message && !/sk_live_|sk_test_|goog_|appl_/i.test(message)) {
    return `${message}${code ? ` (${code})` : ''}${stageNote}`;
  }
  return `${fallback}${code ? ` (${code})` : ''}${stageNote}`;
}

export function toBillingFailure(error: unknown, stage: BillingStage): BillingFailure {
  if (error instanceof BillingFailure) {
    return new BillingFailure({
      message: formatPurchaseError(error),
      code: error.code,
      stage: error.stage || stage,
      underlying: error.underlying,
      readable: error.readable,
      originalMessage: error.originalMessage,
    });
  }
  attachBillingStage(error, stage);
  return new BillingFailure({
    message: formatPurchaseError(error),
    code: purchaseErrorCode(error),
    stage,
    underlying: purchaseUnderlyingMessage(error),
    readable: purchaseReadableCode(error),
    originalMessage: originalPurchaseMessage(error),
  });
}
