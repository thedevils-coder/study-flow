import { Platform } from 'react-native';

import {
  BillingFailure,
  isAlreadyOwnedPurchase,
  isPendingPurchase,
  isUserCancelledPurchase,
  PurchaseCancelledError,
  PurchasePendingError,
  toBillingFailure,
  type BillingStage,
} from '@/lib/billing-errors';
import {
  recordBillingDiagnostic,
  recordBillingError,
  type BillingDiagnosticSnapshot,
} from '@/lib/billing-diagnostics';
import { snapshotFromSession, type SubscriptionSnapshot } from '@/lib/billing-snapshot';
import { logAppEvent } from '@/lib/diagnostics';
import {
  formatPlayOfferDiagnostic,
  inspectPlayOffers,
  missingOfferTokenMessage,
  offerTokenForSubscription,
  playOfferLogDetails,
} from '@/lib/play-offers';
import { PLAY_PACKAGE_NAME, PLAY_PRO_PRODUCT_IDS } from '@/lib/play-subscription';
import { isPaidProductId } from '@/lib/products';
import { isSupabaseConfigured } from '@/lib/config';
import { getSupabase } from '@/lib/supabase';
import { hydrateProfile } from '@/services/profile';
import type { ProductId, UserSession } from '@/types';

export type { SubscriptionSnapshot } from '@/lib/billing-snapshot';
export { snapshotFromSession } from '@/lib/billing-snapshot';

export type StoreSubscriptionProduct = {
  productId: ProductId;
  title: string;
  description: string;
  displayPrice: string;
};

type ExpoIapModule = typeof import('expo-iap');
type PlayPurchase = import('expo-iap').Purchase;
type PlaySubscription = import('expo-iap').ProductSubscription;

let iapModule: ExpoIapModule | null = null;
let configuredForUser: string | null = null;
let lastSetupError: BillingFailure | null = null;
const inflightTokens = new Set<string>();

function billingUnavailableMessage() {
  if (Platform.OS === 'web') {
    return 'Google Play subscriptions are available in the Android app, not on web.';
  }
  if (Platform.OS !== 'android') {
    return 'Google Play subscriptions are available on Android.';
  }
  return 'Purchases need an EAS Android build with Google Play Billing. This screen will not fake a successful purchase.';
}

async function loadIap(): Promise<ExpoIapModule | null> {
  if (Platform.OS !== 'android') return null;
  if (iapModule) return iapModule;
  try {
    iapModule = await import('expo-iap');
    return iapModule;
  } catch {
    return null;
  }
}

function logBillingFailure(stage: BillingStage, error: unknown, extra?: Partial<BillingDiagnosticSnapshot>) {
  recordBillingError(stage, error, {
    configured: Boolean(configuredForUser),
    ...extra,
  });
  logAppEvent('billing', `${stage}_failed`, {
    code: error instanceof BillingFailure ? error.code : undefined,
    sku: extra?.sku,
    productStatus: extra?.productStatus,
    offerCount: extra?.offerCount,
    offerReady: extra?.tokenAvailable,
    basePlanIds: extra?.basePlanIds?.join(',') || undefined,
  });
}

function rethrowPurchase(error: unknown, stage: BillingStage): never {
  if (error instanceof PurchaseCancelledError || error instanceof PurchasePendingError) throw error;
  const failure = toBillingFailure(error, stage);
  logBillingFailure(stage, failure);
  throw failure;
}

export async function configurePurchases(userId: string) {
  configuredForUser = null;
  if (Platform.OS !== 'android') {
    lastSetupError = new BillingFailure({
      message: billingUnavailableMessage(),
      stage: 'configure',
    });
    return;
  }
  const iap = await loadIap();
  if (!iap) {
    lastSetupError = new BillingFailure({
      message: billingUnavailableMessage(),
      stage: 'configure',
    });
    recordBillingDiagnostic({
      stage: 'configure',
      configured: false,
      message: lastSetupError.message,
    });
    return;
  }
  try {
    logAppEvent('billing', 'configure_start', { platform: Platform.OS, packageName: PLAY_PACKAGE_NAME });
    const connected = await iap.initConnection();
    if (connected === false) {
      throw new BillingFailure({
        message: 'Google Play Billing did not connect. Use an EAS Android build signed for com.prabhjotkaur.studyflow.',
        stage: 'configure',
        code: 'init-connection',
      });
    }
    configuredForUser = userId;
    lastSetupError = null;
    recordBillingDiagnostic({
      stage: 'ready',
      configured: true,
      code: '',
      readable: '',
      message: 'Play Billing is connected.',
    });
    logAppEvent('billing', 'configured');
  } catch (error) {
    lastSetupError = toBillingFailure(error, 'configure');
    logBillingFailure('configure', lastSetupError);
    configuredForUser = null;
  }
}

export const isPurchasesReady = () => Boolean(configuredForUser) && Platform.OS === 'android';

export async function resetPurchases() {
  const user = configuredForUser;
  configuredForUser = null;
  if (Platform.OS !== 'android') return;
  const iap = iapModule;
  if (!iap) return;
  try {
    await iap.endConnection();
  } catch {
    // Connection may already be closed.
  }
  iapModule = null;
  logAppEvent('billing', 'reset', { hadUser: Boolean(user) });
}

async function fetchSubscriptionCatalog(iap: ExpoIapModule): Promise<PlaySubscription[]> {
  const products = await iap.fetchProducts({
    skus: [...PLAY_PRO_PRODUCT_IDS],
    type: 'subs',
  });
  return (products ?? []).filter((item): item is PlaySubscription => item.type === 'subs');
}

export async function listStoreSubscriptionProducts(): Promise<StoreSubscriptionProduct[]> {
  if (!configuredForUser) return [];
  const iap = await loadIap();
  if (!iap) return [];
  try {
    const products = await fetchSubscriptionCatalog(iap);
    const inspections = products.map((item) => inspectPlayOffers(item, item.id));
    recordBillingDiagnostic({
      stage: 'products',
      configured: true,
      productIds: products.map((item) => item.id),
      offerCount: inspections.reduce((total, item) => total + item.offerCount, 0),
      tokenAvailable: inspections.some((item) => item.tokenAvailable),
      basePlanIds: [...new Set(inspections.flatMap((item) => item.basePlanIds))],
      message: products.length ? 'store products loaded' : 'no store products',
    });
    return products.flatMap((product) => {
      if (!isPaidProductId(product.id)) return [];
      return [
        {
          productId: product.id,
          title: product.title || product.id,
          description: product.description || '',
          displayPrice: product.displayPrice || '',
        },
      ];
    });
  } catch (error) {
    logBillingFailure('products', error);
    return [];
  }
}

function purchaseMatches(purchase: PlayPurchase, productId: string) {
  return purchase.productId === productId || Boolean(purchase.ids?.includes(productId));
}

function pickPurchase(result: PlayPurchase | PlayPurchase[] | null | undefined, productId: ProductId) {
  const list = Array.isArray(result) ? result : result ? [result] : [];
  return list.find((item) => purchaseMatches(item, productId)) ?? list[0] ?? null;
}

function waitForPurchase(iap: ExpoIapModule, productId: ProductId, timeoutMs = 120000) {
  let settled = false;
  let update: { remove: () => void } | null = null;
  let error: { remove: () => void } | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const finish = (fn: () => void) => {
    if (settled) return;
    settled = true;
    if (timer) clearTimeout(timer);
    update?.remove();
    error?.remove();
    fn();
  };

  const promise = new Promise<PlayPurchase>((resolve, reject) => {
    timer = setTimeout(() => {
      finish(() => reject(new Error('Timed out waiting for Google Play.')));
    }, timeoutMs);
    update = iap.purchaseUpdatedListener((purchase) => {
      if (purchaseMatches(purchase, productId)) finish(() => resolve(purchase));
    });
    error = iap.purchaseErrorListener((err) => {
      finish(() => reject(err));
    });
  });

  return {
    promise,
    cancel() {
      finish(() => undefined);
    },
  };
}

async function syncVerifiedPurchase(purchaseToken: string, productId?: string) {
  if (!isSupabaseConfigured) {
    throw new BillingFailure({
      message: 'Supabase is not configured. Purchases cannot be verified.',
      stage: 'verify',
    });
  }
  if (inflightTokens.has(purchaseToken)) {
    return;
  }
  inflightTokens.add(purchaseToken);
  try {
    const { data, error } = await getSupabase().functions.invoke('play-billing-sync', {
      method: 'POST',
      body: {
        purchaseToken,
        productId: productId ?? null,
      },
    });
    if (error) {
      const payload = data && typeof data === 'object' ? (data as { error?: string; message?: string }) : null;
      const message = payload?.error || payload?.message || error.message;
      if (/requested function was not found/i.test(error.message) || /404/.test(error.message)) {
        throw new BillingFailure({
          message:
            'The play-billing-sync Edge Function is not deployed. Deploy it and configure the Play Developer API service-account secret before granting paid access.',
          stage: 'verify',
        });
      }
      throw new BillingFailure({
        message: message || 'Google Play purchase could not be verified.',
        stage: 'verify',
      });
    }
    const payload = data && typeof data === 'object' ? (data as { error?: string; ok?: boolean }) : null;
    if (payload?.error) {
      throw new BillingFailure({ message: payload.error, stage: 'verify' });
    }
  } finally {
    inflightTokens.delete(purchaseToken);
  }
}

async function finishIfNeeded(iap: ExpoIapModule, purchase: PlayPurchase) {
  try {
    await iap.finishTransaction({ purchase, isConsumable: false });
  } catch {
    // Server-side acknowledge is authoritative.
  }
}

async function verifyAndFinish(iap: ExpoIapModule, purchase: PlayPurchase, session: UserSession) {
  if (purchase.purchaseState === 'pending') {
    throw new PurchasePendingError();
  }
  if ('isSuspendedAndroid' in purchase && purchase.isSuspendedAndroid) {
    throw new Error('This Google Play subscription is suspended. Fix payment in Google Play, then restore.');
  }
  const token = 'purchaseToken' in purchase ? purchase.purchaseToken : null;
  if (!token) {
    throw new BillingFailure({
      message: 'Google Play did not return a purchase token. Paid access was not granted.',
      stage: 'verify',
    });
  }

  await syncVerifiedPurchase(token, purchase.productId);
  await finishIfNeeded(iap, purchase);
  return snapshotFromSession(await hydrateProfile(session));
}

export async function purchaseProduct(productId: ProductId, session: UserSession) {
  if (!isPaidProductId(productId)) {
    throw new Error('Basic is free. Subscribe to Pro through Google Play for the paid plan.');
  }
  if (!configuredForUser) {
    const last =
      lastSetupError ??
      new BillingFailure({
        message: billingUnavailableMessage(),
        stage: 'configure',
      });
    logBillingFailure(last.stage, last);
    throw last;
  }
  const iap = await loadIap();
  if (!iap) throw new BillingFailure({ message: billingUnavailableMessage(), stage: 'configure' });

  let products: PlaySubscription[];
  try {
    products = await fetchSubscriptionCatalog(iap);
    recordBillingDiagnostic({
      stage: 'products',
      configured: true,
      productIds: products.map((item) => item.id),
      message: products.length ? 'store products loaded' : 'store products missing',
    });
  } catch (error) {
    rethrowPurchase(error, 'products');
  }

  const product = products.find((item) => item.id === productId);
  if (!product) {
    throw new BillingFailure({
      message: `This subscription product is not available in Google Play yet. Confirm product ID ${productId} in Play Console, then restore or try again.`,
      stage: 'products',
    });
  }

  const inspection = inspectPlayOffers(product, productId);
  logAppEvent('billing', 'offer_inspect', playOfferLogDetails(inspection));
  recordBillingDiagnostic({
    stage: 'products',
    configured: true,
    sku: inspection.sku,
    productStatus: inspection.productStatus,
    offerCount: inspection.offerCount,
    tokenAvailable: inspection.tokenAvailable,
    basePlanIds: inspection.basePlanIds,
    productIds: products.map((item) => item.id),
    message: formatPlayOfferDiagnostic(inspection),
  });

  const offerToken = offerTokenForSubscription(product, productId);
  if (!offerToken) {
    const failure = new BillingFailure({
      message: missingOfferTokenMessage(inspection),
      stage: 'products',
      code: inspection.productStatus === 'no-offers-available' ? 'no-offers-available' : 'missing-offer-token',
      readable: inspection.productStatus,
    });
    logBillingFailure('products', failure, {
      sku: inspection.sku,
      productStatus: inspection.productStatus,
      offerCount: inspection.offerCount,
      tokenAvailable: inspection.tokenAvailable,
      basePlanIds: inspection.basePlanIds,
    });
    throw failure;
  }

  const pending = waitForPurchase(iap, productId);
  try {
    const requested = await iap.requestPurchase({
      type: 'subs',
      request: {
        google: {
          skus: [productId],
          obfuscatedAccountId: configuredForUser || session.id,
          subscriptionOffers: [{ sku: productId, offerToken }],
        },
      },
    });
    const immediate = pickPurchase(requested, productId);
    if (immediate && 'purchaseToken' in immediate && immediate.purchaseToken) {
      pending.cancel();
      return verifyAndFinish(iap, immediate, session);
    }
    return verifyAndFinish(iap, await pending.promise, session);
  } catch (error) {
    pending.cancel();
    if (isUserCancelledPurchase(error)) throw new PurchaseCancelledError();
    if (isPendingPurchase(error)) throw new PurchasePendingError();
    if (isAlreadyOwnedPurchase(error)) {
      return restorePurchases(session);
    }
    rethrowPurchase(error, 'purchase');
  }
}

export async function restorePurchases(session: UserSession) {
  if (!configuredForUser) {
    throw new BillingFailure({
      message: billingUnavailableMessage(),
      stage: 'restore',
    });
  }
  const iap = await loadIap();
  if (!iap) {
    throw new BillingFailure({
      message: billingUnavailableMessage(),
      stage: 'restore',
    });
  }

  let purchases: PlayPurchase[] = [];
  try {
    purchases = await iap.getAvailablePurchases({ includeSuspendedAndroid: true });
  } catch (error) {
    rethrowPurchase(error, 'restore');
  }

  const playPurchases = purchases.filter((item) => {
    if (!item.purchaseToken || item.purchaseState === 'pending') return false;
    const sku = item.productId || item.ids?.[0];
    return Boolean(sku && PLAY_PRO_PRODUCT_IDS.includes(sku as (typeof PLAY_PRO_PRODUCT_IDS)[number]));
  });
  if (!playPurchases.length) {
    return snapshotFromSession(await hydrateProfile(session));
  }

  let lastError: unknown;
  let synced = 0;
  for (const purchase of playPurchases) {
    if ('isSuspendedAndroid' in purchase && purchase.isSuspendedAndroid) continue;
    const token = purchase.purchaseToken;
    if (!token) continue;
    try {
      await syncVerifiedPurchase(token, purchase.productId);
      await finishIfNeeded(iap, purchase);
      synced += 1;
    } catch (error) {
      lastError = error;
    }
  }

  if (!synced && lastError) rethrowPurchase(lastError, 'restore');
  return snapshotFromSession(await hydrateProfile(session));
}
