export type PlayOfferLike = {
  id?: string | null;
  offerTokenAndroid?: string | null;
};

export type PlayProductLike = {
  id?: string;
  subscriptionOffers?: PlayOfferLike[] | null;
};

export function offerTokenForSubscription(product: PlayProductLike, sku: string): string | null {
  const offers = product.subscriptionOffers ?? [];
  const matching = offers.find(
    (item) => item.offerTokenAndroid && (!item.id || item.id === sku || item.id === product.id),
  );
  return matching?.offerTokenAndroid ?? offers.find((item) => item.offerTokenAndroid)?.offerTokenAndroid ?? null;
}
