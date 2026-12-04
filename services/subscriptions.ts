import { Platform } from 'react-native';
import Purchases, { type CustomerInfo } from 'react-native-purchases';

import {
  attachBillingStage,
  formatPurchaseError,
  isAndroidPlayBillingKey,
  purchaseErrorCode,
  purchaseUnderlyingMessage,
  type BillingStage,
} from '@/lib/billing-errors';
import { findPackage, packagesFromOfferings } from '@/lib/billing-packages';
import { isRevenueCatConfigured, publicConfig } from '@/lib/config';
import { logAppEvent } from '@/lib/diagnostics';
import {
  ENTITLEMENT_BASIC,
  ENTITLEMENT_LEGACY_PREMIUM,
  ENTITLEMENT_PRO,
  normalizePlan,
} from '@/lib/entitlements';
import { isPaidProductId } from '@/lib/products';
import type { Plan, ProductId, SubscriptionStatus, UserSession } from '@/types';

let configured = false;

export type SubscriptionSnapshot = Pick<
  UserSession,
  'plan' | 'subscriptionStatus' | 'trialEndsAt' | 'productId' | 'willRenew' | 'entitlements'
>;

const emptySnapshot = (): SubscriptionSnapshot => ({
  plan: 'none',
  subscriptionStatus: 'none',
  entitlements: [],
});

export function subscriptionFromCustomerInfo(info: CustomerInfo): SubscriptionSnapshot {
  const active = info.entitlements.active;
  const pro = active[ENTITLEMENT_PRO];
  const basic = active[ENTITLEMENT_BASIC] ?? active[ENTITLEMENT_LEGACY_PREMIUM] ?? active[publicConfig.revenueCatEntitlementId];
  const entitlement = pro ?? basic;

  if (!entitlement) return emptySnapshot();

  const plan: Plan = pro ? 'pro' : 'basic';

  let status: SubscriptionStatus = 'active';
  if (!entitlement.willRenew) status = 'cancelled';

  return {
    plan: normalizePlan(plan),
    subscriptionStatus: status,
    trialEndsAt: entitlement.expirationDate,
    productId: entitlement.productIdentifier,
    willRenew: entitlement.willRenew,
    entitlements: Object.keys(active),
  };
}

function logBillingFailure(stage: BillingStage, error: unknown, extra?: Record<string, unknown>) {
  logAppEvent('billing', `${stage}_failed`, {
    code: purchaseErrorCode(error),
    underlying: purchaseUnderlyingMessage(error),
    ...extra,
  });
}

export async function configurePurchases(appUserId: string) {
  if (configured || Platform.OS === 'web' || !isRevenueCatConfigured(Platform.OS)) return;
  const apiKey =
    Platform.OS === 'ios' ? publicConfig.revenueCatIosKey : publicConfig.revenueCatAndroidKey;
  if (!apiKey) return;
  try {
    logAppEvent('billing', 'configure_start', {
      platform: Platform.OS,
      keyPrefix: apiKey.slice(0, 5),
      keyLength: apiKey.trim().length,
      androidKeyOk: Platform.OS !== 'android' || isAndroidPlayBillingKey(apiKey),
    });
    Purchases.configure({ apiKey, appUserID: appUserId });
    try {
      await Purchases.logIn(appUserId);
    } catch (error) {
      logBillingFailure('login', error);
    }
    try {
      await Purchases.getCustomerInfo();
    } catch (error) {
      logBillingFailure('configure', error);
    }
    configured = true;
    logAppEvent('billing', 'configured');
  } catch (error) {
    logBillingFailure('configure', error);
    configured = false;
  }
}

export const isPurchasesReady = () => configured;

function rethrowPurchase(error: unknown, stage: BillingStage): never {
  attachBillingStage(error, stage);
  logBillingFailure(stage, error);
  throw new Error(formatPurchaseError(error));
}

export async function purchaseProduct(productId: ProductId) {
  if (!isPaidProductId(productId)) {
    throw new Error('Basic is free. Subscribe to Pro through Google Play for the paid plan.');
  }
  if (!configured) {
    throw new Error(
      'Google Play Billing is not available in this build. Use an EAS Android build signed for com.prabhjotkaur.studyflow.',
    );
  }

  let packages;
  try {
    const offerings = await Purchases.getOfferings();
    packages = packagesFromOfferings(offerings);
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
    try {
      const products = await Purchases.getProducts([productId]);
      const product = products.find(
        (item) => item.identifier === productId || item.identifier.includes(productId),
      );
      logAppEvent('billing', 'products', { productId, count: products.length, found: Boolean(product) });
      if (!product) {
        throw new Error(
          'This Pro plan is not available from Google Play on this account yet. Confirm the monthly and yearly products are active, then restore or try again.',
        );
      }
      const result = await Purchases.purchaseStoreProduct(product);
      return subscriptionFromCustomerInfo(result.customerInfo);
    } catch (error) {
      rethrowPurchase(error, purchaseErrorCode(error) ? 'products' : 'purchase');
    }
  }

  try {
    const result = await Purchases.purchasePackage(pkg);
    return subscriptionFromCustomerInfo(result.customerInfo);
  } catch (error) {
    rethrowPurchase(error, 'purchase');
  }
}

export async function restorePurchases() {
  if (!configured) {
    throw new Error('Google Play Billing is not available in this build.');
  }
  try {
    return subscriptionFromCustomerInfo(await Purchases.restorePurchases());
  } catch (error) {
    rethrowPurchase(error, 'restore');
  }
}

export async function customerInfo() {
  if (!configured) return emptySnapshot();
  return subscriptionFromCustomerInfo(await Purchases.getCustomerInfo());
}
