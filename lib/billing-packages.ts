import type { PurchasesOfferings, PurchasesPackage, PurchasesStoreProduct, SubscriptionOption } from 'react-native-purchases';

import { PRODUCT_IDS } from '@/lib/products';
import type { ProductId } from '@/types';

const productMatchers: Record<ProductId, string[]> = {
  [PRODUCT_IDS.basicMonthly]: ['basic_monthly', 'basicmonthly', 'monthly'],
  [PRODUCT_IDS.basicYearly]: ['basic_yearly', 'basicyearly', 'yearly', 'annual'],
  [PRODUCT_IDS.proMonthly]: ['pro_monthly', 'promonthly'],
  [PRODUCT_IDS.proYearly]: ['pro_yearly', 'proyearly'],
};

export function packagesFromOfferings(offerings: Pick<PurchasesOfferings, 'current' | 'all'>) {
  const seen = new Set<string>();
  const packages: PurchasesPackage[] = [];
  const add = (list?: PurchasesPackage[]) => {
    for (const item of list ?? []) {
      const key = `${item.identifier}:${item.product.identifier}`;
      if (seen.has(key)) continue;
      seen.add(key);
      packages.push(item);
    }
  };
  add(offerings.current?.availablePackages);
  for (const offering of Object.values(offerings.all ?? {})) {
    add(offering.availablePackages);
  }
  return packages;
}

export function googlePlaySubscriptionOption(product: PurchasesStoreProduct): SubscriptionOption | null {
  return product.defaultOption ?? product.subscriptionOptions?.[0] ?? null;
}

export function findPackage(packages: PurchasesPackage[], productId: ProductId) {
  const exact = packages.find(
    (item) =>
      item.product.identifier === productId ||
      item.identifier === productId ||
      item.product.identifier.includes(productId),
  );
  if (exact) return exact;

  const needles = productMatchers[productId];
  return packages.find((item) =>
    needles.some((needle) =>
      `${item.identifier} ${item.product.identifier}`.toLowerCase().includes(needle),
    ),
  );
}
