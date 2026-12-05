export type BillingStage = 'configure' | 'products' | 'purchase' | 'restore' | 'verify';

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

export class PurchaseCancelledError extends Error {
  constructor() {
    super('Purchase cancelled.');
    this.name = 'PurchaseCancelledError';
  }
}

export class PurchasePendingError extends Error {
  constructor() {
    super('This purchase is pending. Access unlocks after Google Play completes payment.');
    this.name = 'PurchasePendingError';
  }
}

const CODE_RE = /(?:^|[^\d-])(-?\d{1,2})(?:[^\d]|$)/;

export function purchaseErrorCode(error: unknown): string {
  if (!error || typeof error !== 'object') {
    if (error instanceof Error) {
      const match = error.message.match(/code[:\s]+(-?\d+)/i) || error.message.match(CODE_RE);
      return match?.[1] ?? '';
    }
    return '';
  }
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
    stage === 'products' ||
    stage === 'purchase' ||
    stage === 'restore' ||
    stage === 'verify'
    ? stage
    : '';
}

export function attachBillingStage(error: unknown, stage: BillingStage) {
  if (error && typeof error === 'object') {
    (error as { stage?: BillingStage }).stage = stage;
  }
  return error;
}

export function valueToSafeBillingText(value: string) {
  return value
    .replace(/goog_[A-Za-z0-9_-]+/gi, '[redacted]')
    .replace(/appl_[A-Za-z0-9_-]+/gi, '[redacted]')
    .replace(/test_[A-Za-z0-9_-]+/gi, '[redacted]')
    .replace(/sk_(live|test)_[A-Za-z0-9_-]+/gi, '[redacted]')
    .replace(/-----BEGIN[\s\S]+?-----\s*$/gim, '[redacted]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180);
}

function originalPurchaseMessage(error: unknown) {
  if (error instanceof BillingFailure && error.originalMessage) return error.originalMessage;
  if (error instanceof Error) return valueToSafeBillingText(error.message);
  return '';
}

export function isUserCancelledPurchase(error: unknown) {
  if (error instanceof PurchaseCancelledError) return true;
  const code = purchaseErrorCode(error).toLowerCase();
  const readable = purchaseReadableCode(error).toLowerCase();
  return (
    code === '1' ||
    code.includes('user-cancelled') ||
    code.includes('user_cancelled') ||
    readable.includes('user-cancelled') ||
    readable.includes('user cancelled')
  );
}

export function isPendingPurchase(error: unknown) {
  if (error instanceof PurchasePendingError) return true;
  const code = purchaseErrorCode(error).toLowerCase();
  return code.includes('pending') || code.includes('deferred');
}

export function isAlreadyOwnedPurchase(error: unknown) {
  const code = purchaseErrorCode(error).toLowerCase();
  const message = error instanceof Error ? error.message.toLowerCase() : '';
  return code === '7' || code.includes('already-owned') || code.includes('already_owned') || message.includes('already owned');
}

export function formatPurchaseError(error: unknown, fallback = 'Purchase did not complete.') {
  if (error instanceof PurchaseCancelledError) return error.message;
  if (error instanceof PurchasePendingError) return error.message;
  const code = purchaseErrorCode(error);
  const normalized = code.replace(/^-/, '').toLowerCase();
  const stage = billingStage(error);
  const stageNote = stage ? ` Failed during ${stage}.` : '';
  const readable = purchaseReadableCode(error);
  const underlying = purchaseUnderlyingMessage(error);
  const original = originalPurchaseMessage(error);
  const detail = [readable, underlying || original]
    .filter(Boolean)
    .filter((item, index, list) => list.indexOf(item) === index)
    .join(': ');
  const detailNote = detail && !/sk_live_|sk_test_|goog_|appl_|PRIVATE KEY/i.test(detail) ? ` ${detail}` : '';

  if (isUserCancelledPurchase(error) || normalized === '1') return 'The purchase was cancelled.';
  if (isPendingPurchase(error)) {
    return 'This purchase is pending. Access unlocks after Google Play completes payment.';
  }
  if (normalized === '2' || normalized === '10' || normalized === '12' || normalized.includes('network') || normalized.includes('timeout') || normalized.includes('service-unavailable')) {
    return `Google Play is temporarily unavailable. Check your connection and try again.${stageNote}${detailNote}`;
  }
  if (normalized === '3' || normalized === '19' || normalized.includes('billing-unavailable')) {
    return `This Google Play account is not allowed to buy this subscription. Use a tester or purchaser account on this device.${stageNote}${detailNote}`;
  }
  if (normalized === '5' || normalized.includes('item-unavailable') || normalized.includes('sku-not-found')) {
    return `This Pro plan is not available from Google Play on this account yet. Confirm the monthly and yearly products are active in Play Console.${stageNote}${detailNote}`;
  }
  if (normalized === '7' || normalized.includes('already-owned')) {
    return 'This subscription is already active. Use Restore purchases if Pro is missing.';
  }
  if (error instanceof Error && /not available in this build/i.test(error.message)) {
    return error.message;
  }
  const message = error instanceof Error ? valueToSafeBillingText(error.message) : '';
  if (message && !/sk_live_|sk_test_|goog_|appl_|PRIVATE KEY/i.test(message)) {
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
