import {
  type BillingStage,
  type PlayBillingKeyKind,
  purchaseErrorCode,
  purchaseReadableCode,
  purchaseUnderlyingMessage,
  valueToSafeBillingText,
} from '@/lib/billing-errors';
import { logAppEvent } from '@/lib/diagnostics';

export const ANDROID_APPLICATION_ID = 'com.prabhjotkaur.studyflow';

export type BillingDiagnosticSnapshot = {
  stage: BillingStage | 'ready' | 'idle';
  code: string;
  readable: string;
  message: string;
  underlying: string;
  configured: boolean;
  androidKeyKind: PlayBillingKeyKind;
  packageName: string;
  offeringCount?: number;
  productIds?: string[];
  at: string;
};

const emptySnapshot = (): BillingDiagnosticSnapshot => ({
  stage: 'idle',
  code: '',
  readable: '',
  message: '',
  underlying: '',
  configured: false,
  androidKeyKind: 'missing',
  packageName: ANDROID_APPLICATION_ID,
  at: '',
});

let last = emptySnapshot();

export function getBillingDiagnostic() {
  return last;
}

export function recordBillingDiagnostic(update: Partial<BillingDiagnosticSnapshot> & { stage: BillingDiagnosticSnapshot['stage'] }) {
  last = {
    ...last,
    ...update,
    packageName: ANDROID_APPLICATION_ID,
    message: valueToSafeBillingText(update.message ?? last.message),
    underlying: valueToSafeBillingText(update.underlying ?? last.underlying),
    readable: valueToSafeBillingText(update.readable ?? last.readable),
    productIds: (update.productIds ?? last.productIds)?.slice(0, 8),
    at: new Date().toISOString(),
  };
  logAppEvent('billing', `${update.stage}_status`, {
    code: last.code,
    readable: last.readable,
    configured: last.configured,
    androidKeyKind: last.androidKeyKind,
    offeringCount: last.offeringCount,
    productIds: last.productIds?.join(','),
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
    `Public Android key: ${snapshot.androidKeyKind}`,
    `Package: ${snapshot.packageName}`,
    `SDK ready: ${snapshot.configured ? 'yes' : 'no'}`,
    `Offerings: ${snapshot.offeringCount ?? 'n/a'}`,
    `Products: ${products}`,
  ];
  if (snapshot.underlying) lines.push(`Store detail: ${snapshot.underlying}`);
  else if (snapshot.message) lines.push(`Detail: ${valueToSafeBillingText(snapshot.message)}`);
  lines.push('This summary never includes API keys. Screenshot it if billing fails.');
  return lines.join('\n');
}
