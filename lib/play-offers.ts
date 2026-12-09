/**
 * Google Play / expo-iap 6.7.2 subscription offers.
 *
 * OpenIAP maps Play Billing `subscriptionOfferDetails` onto
 * `subscriptionOffers[]` with `offerTokenAndroid` and `basePlanIdAndroid`.
 * A regular base plan has no Play `offerId`; OpenIAP then sets `id` to the
 * base-plan id (for example `p1m` / `p1y`), not the product SKU.
 * Billing Library 8+ can still return the SKU with
 * `productStatusAndroid: 'no-offers-available'` and an empty offer list.
 */

export type PlayProductStatus = 'ok' | 'not-found' | 'no-offers-available' | 'unknown' | (string & {});

export type PlayOfferLike = {
  id?: string | null;
  offerId?: string | null;
  offerTokenAndroid?: string | null;
  offerToken?: string | null;
  basePlanIdAndroid?: string | null;
  basePlanId?: string | null;
};

export type PlayProductLike = {
  id?: string;
  productStatusAndroid?: PlayProductStatus | null;
  subscriptionOffers?: PlayOfferLike[] | null;
  subscriptionOfferDetailsAndroid?: PlayOfferLike[] | null;
  subscriptionOfferDetails?: PlayOfferLike[] | null;
};

export type PlayOfferInspection = {
  sku: string;
  productStatus: string;
  offerCount: number;
  tokenAvailable: boolean;
  basePlanIds: string[];
};

const MONTHLY_BASE_PLAN_IDS = ['p1m', 'monthly', 'month'];
const YEARLY_BASE_PLAN_IDS = ['p1y', 'yearly', 'year', 'annual'];

function normalizeId(value: string | null | undefined) {
  return String(value ?? '').trim().toLowerCase();
}

export function readOfferToken(offer: PlayOfferLike | null | undefined): string | null {
  const token = String(offer?.offerTokenAndroid || offer?.offerToken || '').trim();
  return token || null;
}

export function readBasePlanId(offer: PlayOfferLike | null | undefined): string {
  return String(offer?.basePlanIdAndroid || offer?.basePlanId || '').trim();
}

export function collectPlayOffers(product: PlayProductLike | null | undefined): PlayOfferLike[] {
  if (!product) return [];
  return [
    ...(product.subscriptionOffers ?? []),
    ...(product.subscriptionOfferDetailsAndroid ?? []),
    ...(product.subscriptionOfferDetails ?? []),
  ];
}

function basePlanHintsForSku(sku: string) {
  const value = normalizeId(sku);
  if (value.includes('yearly') || value.includes('annual') || value.endsWith('_year')) {
    return YEARLY_BASE_PLAN_IDS;
  }
  if (value.includes('monthly') || value.endsWith('_month')) {
    return MONTHLY_BASE_PLAN_IDS;
  }
  return [...MONTHLY_BASE_PLAN_IDS, ...YEARLY_BASE_PLAN_IDS];
}

function offerRank(offer: PlayOfferLike, sku: string, productId: string): number {
  if (!readOfferToken(offer)) return -1;
  const id = normalizeId(offer.id);
  const offerId = normalizeId(offer.offerId);
  const basePlanId = normalizeId(readBasePlanId(offer));
  const skuId = normalizeId(sku);
  const product = normalizeId(productId);
  const hints = basePlanHintsForSku(sku);

  if (id === skuId || id === product) return 100;
  if (hints.includes(id) || (hints.includes(basePlanId) && (!id || id === basePlanId))) return 90;
  if (!offerId && (!id || id === basePlanId)) return 80;
  if (id === basePlanId && basePlanId) return 80;
  return 10;
}

export function inspectPlayOffers(product: PlayProductLike, sku: string): PlayOfferInspection {
  const offers = collectPlayOffers(product);
  const basePlanIds = [...new Set(offers.map((item) => readBasePlanId(item) || String(item.id ?? '').trim()).filter(Boolean))];
  return {
    sku,
    productStatus: String(product.productStatusAndroid || 'unknown'),
    offerCount: offers.length,
    tokenAvailable: offers.some((item) => Boolean(readOfferToken(item))),
    basePlanIds,
  };
}

export function offerTokenForSubscription(product: PlayProductLike, sku: string): string | null {
  const productId = product.id || sku;
  const ranked = collectPlayOffers(product)
    .map((offer) => ({ offer, rank: offerRank(offer, sku, productId) }))
    .filter((item) => item.rank >= 0)
    .sort((left, right) => right.rank - left.rank);
  return ranked[0] ? readOfferToken(ranked[0].offer) : null;
}

export function missingOfferTokenMessage(inspection: PlayOfferInspection) {
  return `Google Play returned no eligible offer for ${inspection.sku} on this account or install. Use a license tester and install from a Play testing track.`;
}

export function formatPlayOfferDiagnostic(inspection: PlayOfferInspection) {
  const plans = inspection.basePlanIds.length ? inspection.basePlanIds.join(', ') : 'none';
  return [
    `SKU: ${inspection.sku}`,
    `Product status: ${inspection.productStatus}`,
    `Offers: ${inspection.offerCount}`,
    `Offer token: ${inspection.tokenAvailable ? 'present' : 'missing'}`,
    `Base plans: ${plans}`,
  ].join('. ');
}

export function playOfferLogDetails(inspection: PlayOfferInspection) {
  return {
    sku: inspection.sku,
    productStatus: inspection.productStatus,
    offerCount: inspection.offerCount,
    offerReady: inspection.tokenAvailable,
    basePlanIds: inspection.basePlanIds.join(',') || 'none',
  };
}
