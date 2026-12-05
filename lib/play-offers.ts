export type PlayOfferLike = {
  id?: string | null;
  offerTokenAndroid?: string | null;
};

export type PlayProductLike = {
  id?: string;
  subscriptionOffers?: PlayOfferLike[] | null;
};

export function offerTokenForSubscription(product: PlayProductLike, sku: string): string | null {
  const offers = (product.subscriptionOffers ?? []).filter((item) => Boolean(item.offerTokenAndroid));
  if (!offers.length) return null;
  const basePlan = offers.find((item) => !item.id);
  if (basePlan?.offerTokenAndroid) return basePlan.offerTokenAndroid;
  const matching = offers.find((item) => item.id === sku || item.id === product.id);
  return (matching ?? offers[0])?.offerTokenAndroid ?? null;
}
