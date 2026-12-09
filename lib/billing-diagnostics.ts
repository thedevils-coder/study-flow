import {
  type BillingStage,
  purchaseErrorCode,
  purchaseReadableCode,
  purchaseUnderlyingMessage,
  valueToSafeBillingText,
} from '@/lib/billing-errors';
import { PLAY_PACKAGE_NAME } from '@/lib/play-subscription';
import { logAppEvent } from '@/lib/diagnostics';

export const ANDROID_APPLICATION_ID = PLAY_PACKAGE_NAME;

export type BillingDiagnosticSnapshot = {
  stage: BillingStage | 'ready' | 'idle';
  code: string;
  readable: string;
  message: string;
  underlying: string;
  configured: boolean;
  packageName: string;
  productIds?: string[];
  sku?: string;
  productStatus?: string;
  offerCount?: number;
  tokenAvailable?: boolean;
  basePlanIds?: string[];
  at: string;
};

const emptySnapshot = (): BillingDiagnosticSnapshot => ({
  stage: 'idle',
  code: '',
  readable: '',
  message: '',
  underlying: '',
  configured: false,
  packageName: ANDROID_APPLICATION_ID,
  at: '',
});

let last = emptySnapshot();

export function getBillingDiagnostic() {
  return last;
}

export function recordBillingDiagnostic(
  update: Partial<BillingDiagnosticSnapshot> & { stage: BillingDiagnosticSnapshot['stage'] },
) {
  last = {
    ...last,
    ...update,
    packageName: ANDROID_APPLICATION_ID,
    message: valueToSafeBillingText(update.message ?? last.message),
    underlying: valueToSafeBillingText(update.underlying ?? last.underlying),
    readable: valueToSafeBillingText(update.readable ?? last.readable),
    productIds: (update.productIds ?? last.productIds)?.slice(0, 8),
    basePlanIds: (update.basePlanIds ?? last.basePlanIds)?.slice(0, 8),
    at: new Date().toISOString(),
  };
  logAppEvent('billing', `${update.stage}_status`, {
    code: last.code,
    readable: last.readable,
    configured: last.configured,
    productIds: last.productIds?.join(','),
    sku: last.sku,
    productStatus: last.productStatus,
    offerCount: last.offerCount,
    offerReady: last.tokenAvailable,
    basePlanIds: last.basePlanIds?.join(','),
  });
  return last;
}

export function recordBillingError(stage: BillingStage, error: unknown, extra?: Partial<BillingDiagnosticSnapshot>) {
  return recordBillingDiagnostic({
    stage,
    code: purchaseErrorCode(error),
    readable: purchaseReadableCode(error),
    message: error instanceof Error ? error.message : String(error ?? ''),
    underlying: purchaseUnderlyingMessage(error),
    ...extra,
  });
}

export function formatBillingDiagnostic(snapshot: BillingDiagnosticSnapshot = last) {
  if (snapshot.stage === 'idle') {
    return 'Play billing has not run yet on this device.';
  }
  const products = snapshot.productIds?.length ? snapshot.productIds.join(', ') : 'none';
  const lines = [
    `Play billing stage: ${snapshot.stage}`,
    `Error code: ${snapshot.code || 'none'}`,
    `SDK code: ${snapshot.readable || 'none'}`,
    `Package: ${snapshot.packageName}`,
    `Play Billing ready: ${snapshot.configured ? 'yes' : 'no'}`,
    `Products: ${products}`,
  ];
  if (snapshot.sku) lines.push(`SKU: ${snapshot.sku}`);
  if (snapshot.productStatus) lines.push(`Product status: ${snapshot.productStatus}`);
  if (typeof snapshot.offerCount === 'number') lines.push(`Offers: ${snapshot.offerCount}`);
  if (typeof snapshot.tokenAvailable === 'boolean') {
    lines.push(`Offer token: ${snapshot.tokenAvailable ? 'present' : 'missing'}`);
  }
  if (snapshot.basePlanIds?.length) lines.push(`Base plans: ${snapshot.basePlanIds.join(', ')}`);
  if (snapshot.underlying) lines.push(`Store detail: ${snapshot.underlying}`);
  else if (snapshot.message) lines.push(`Detail: ${valueToSafeBillingText(snapshot.message)}`);
  lines.push('This summary never includes API keys or offer tokens. Screenshot it if billing fails.');
  return lines.join('\n');
}
