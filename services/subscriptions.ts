import { Platform } from 'react-native';
import Purchases, { LOG_LEVEL } from 'react-native-purchases';

import { subscriptionFromCustomerInfo as mapCustomerInfo } from '@/lib/billing-customer';
import {
  BillingFailure,
  isAndroidPlayBillingKey,
  isInvalidCredentialsError,
  playBillingKeyKind,
  purchaseErrorCode,
  toBillingFailure,
  type BillingStage,
} from '@/lib/billing-errors';
import { recordBillingDiagnostic, recordBillingError } from '@/lib/billing-diagnostics';
import { findPackage, googlePlaySubscriptionOption, packagesFromOfferings } from '@/lib/billing-packages';
import { isRevenueCatConfigured, publicConfig } from '@/lib/config';
import { logAppEvent } from '@/lib/diagnostics';
import { isPaidProductId } from '@/lib/products';
import type { ProductId } from '@/types';

export { subscriptionFromCustomerInfo } from '@/lib/billing-customer';
export type { SubscriptionSnapshot } from '@/lib/billing-customer';

function fromCustomerInfo(info: Parameters<typeof mapCustomerInfo>[0]) {
  return mapCustomerInfo(info, publicConfig.revenueCatEntitlementId);
}

let configuredForUser: string | null = null;
let logHandlerAttached = false;
let lastSetupError: BillingFailure | null = null;

function androidKeyKind() {
  return playBillingKeyKind(publicConfig.revenueCatAndroidKey);
}

function attachPurchasesLogHandler() {
  if (logHandlerAttached || Platform.OS === 'web') return;
  try {
    Purchases.setLogLevel(LOG_LEVEL.WARN);
    Purchases.setLogHandler((level, message) => {
      if (level === LOG_LEVEL.ERROR || level === LOG_LEVEL.WARN) {
        logAppEvent('billing', 'sdk_log', { level, message });
      }
    });
    logHandlerAttached = true;
  } catch {
    // Native module is missing in Expo Go / web.
  }
}

function logBillingFailure(stage: BillingStage, error: unknown, extra?: Record<string, unknown>) {
  recordBillingError(stage, error, {
    configured: Boolean(configuredForUser),
    androidKeyKind: androidKeyKind(),
    ...extra,
  });
  logAppEvent('billing', `${stage}_failed`, {
    code: purchaseErrorCode(error),
    underlying: error instanceof BillingFailure ? error.underlying : undefined,
    readable: error instanceof BillingFailure ? error.readable : undefined,
    ...extra,
  });
}

export async function configurePurchases(appUserId: string) {
  if (Platform.OS === 'web' || !isRevenueCatConfigured(Platform.OS)) return;
  const apiKey =
    Platform.OS === 'ios' ? publicConfig.revenueCatIosKey : publicConfig.revenueCatAndroidKey;
  if (!apiKey) {
    lastSetupError = new BillingFailure({
      message: 'Google Play Billing is not available in this build. Use an EAS Android build signed for com.prabhjotkaur.studyflow.',
      stage: 'configure',
      readable: 'MISSING_ANDROID_SDK_KEY',
    });
    recordBillingDiagnostic({
      stage: 'configure',
      configured: false,
      androidKeyKind: 'missing',
      message: lastSetupError.message,
    });
    return;
  }
  if (Platform.OS === 'android' && !isAndroidPlayBillingKey(apiKey)) {
    const kind = playBillingKeyKind(apiKey);
    lastSetupError = new BillingFailure({
      message: `Google Play could not start this subscription (error -11 / 11). Failed during configure. This build has a ${kind} public SDK key; Android requires goog_ for com.prabhjotkaur.studyflow.`,
      code: '11',
      stage: 'configure',
      readable: 'INVALID_CREDENTIALS',
      originalMessage: `android key kind ${kind}`,
    });
    logBillingFailure('configure', lastSetupError, { androidKeyKind: kind });
    configuredForUser = null;
    return;
  }

  attachPurchasesLogHandler();
  try {
    logAppEvent('billing', 'configure_start', {
      platform: Platform.OS,
      keyPrefix: apiKey.slice(0, 5),
      keyLength: apiKey.trim().length,
      androidKeyOk: Platform.OS !== 'android' || isAndroidPlayBillingKey(apiKey),
    });
    const alreadyConfigured = await Purchases.isConfigured().catch(() => false);
    if (!alreadyConfigured) {
      Purchases.configure({ apiKey, appUserID: appUserId });
    }
    if (configuredForUser !== appUserId) {
      try {
        await Purchases.logIn(appUserId);
      } catch (error) {
        lastSetupError = toBillingFailure(error, 'login');
        logBillingFailure('login', lastSetupError);
        configuredForUser = null;
        if (isInvalidCredentialsError(error)) return;
        throw error;
      }
    }
    try {
      await Purchases.getCustomerInfo();
    } catch (error) {
      lastSetupError = toBillingFailure(error, 'configure');
      logBillingFailure('configure', lastSetupError);
      configuredForUser = null;
      if (isInvalidCredentialsError(error)) return;
      throw error;
    }
    configuredForUser = appUserId;
    lastSetupError = null;
    recordBillingDiagnostic({
      stage: 'ready',
      configured: true,
      androidKeyKind: androidKeyKind(),
      code: '',
      readable: '',
      message: 'Play Billing SDK is configured.',
    });
    logAppEvent('billing', 'configured');
  } catch (error) {
    lastSetupError = toBillingFailure(error, 'configure');
    logBillingFailure('configure', lastSetupError);
    configuredForUser = null;
  }
}

export const isPurchasesReady = () => Boolean(configuredForUser);

export async function resetPurchases() {
  configuredForUser = null;
  if (Platform.OS === 'web') return;
  try {
    if (await Purchases.isConfigured()) await Purchases.logOut();
  } catch {
    // Logging out an anonymous user is expected on some sessions.
  }
}

function rethrowPurchase(error: unknown, stage: BillingStage): never {
  const failure = toBillingFailure(error, stage);
  logBillingFailure(stage, failure);
  throw failure;
}

export async function purchaseProduct(productId: ProductId) {
  if (!isPaidProductId(productId)) {
    throw new Error('Basic is free. Subscribe to Pro through Google Play for the paid plan.');
  }
  if (!configuredForUser) {
    const last =
      lastSetupError ??
      new BillingFailure({
        message:
          'Google Play Billing is not available in this build. Use an EAS Android build signed for com.prabhjotkaur.studyflow.',
        stage: 'configure',
        code: '',
      });
    logBillingFailure(last.stage, last);
    throw last;
  }

  let packages;
  try {
    const offerings = await Purchases.getOfferings();
    packages = packagesFromOfferings(offerings);
    recordBillingDiagnostic({
      stage: 'offerings',
      configured: true,
      androidKeyKind: androidKeyKind(),
      offeringCount: packages.length,
      productIds: packages.map((item) => item.product.identifier),
      message: offerings.current ? 'current offering present' : 'no current offering',
    });
    logAppEvent('billing', 'offerings', {
      current: Boolean(offerings.current),
      packageCount: packages.length,
      productId,
      identifiers: packages.map((item) => item.product.identifier).slice(0, 8).join(','),
    });
  } catch (error) {
    rethrowPurchase(error, 'offerings');
  }

  const pkg = findPackage(packages, productId);
  if (!pkg) {
    let product;
    try {
      const products = await Purchases.getProducts([productId], Purchases.PRODUCT_CATEGORY.SUBSCRIPTION);
      product = products.find(
        (item) => item.identifier === productId || item.identifier.includes(productId),
      );
      recordBillingDiagnostic({
        stage: 'products',
        configured: true,
        androidKeyKind: androidKeyKind(),
        productIds: products.map((item) => item.identifier),
        message: product ? 'store product found' : 'store product missing',
      });
      logAppEvent('billing', 'products', { productId, count: products.length, found: Boolean(product) });
    } catch (error) {
      rethrowPurchase(error, 'products');
    }
    if (!product) {
      throw new Error(
        'This Pro plan is not available from Google Play on this account yet. Confirm the monthly and yearly products are active, then restore or try again.',
      );
    }
    try {
      const option = googlePlaySubscriptionOption(product);
      const result = option
        ? await Purchases.purchaseSubscriptionOption(option)
        : await Purchases.purchaseStoreProduct(product);
      return fromCustomerInfo(result.customerInfo);
    } catch (error) {
      rethrowPurchase(error, 'purchase');
    }
  }

  try {
    const result = await Purchases.purchasePackage(pkg);
    return fromCustomerInfo(result.customerInfo);
  } catch (error) {
    rethrowPurchase(error, 'purchase');
  }
}

export async function restorePurchases() {
  if (!configuredForUser) {
    throw new Error('Google Play Billing is not available in this build.');
  }
  try {
    return fromCustomerInfo(await Purchases.restorePurchases());
  } catch (error) {
    rethrowPurchase(error, 'restore');
  }
}

export async function customerInfo() {
  if (!configuredForUser) return null;
  return fromCustomerInfo(await Purchases.getCustomerInfo());
}
