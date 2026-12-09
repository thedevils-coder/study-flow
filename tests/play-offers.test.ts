import { describe, expect, it } from 'vitest';

import { formatBillingDiagnostic, recordBillingDiagnostic } from '@/lib/billing-diagnostics';
import { BillingFailure, formatPurchaseError } from '@/lib/billing-errors';
import {
  formatPlayOfferDiagnostic,
  inspectPlayOffers,
  missingOfferTokenMessage,
  offerTokenForSubscription,
  playOfferLogDetails,
  type PlayProductLike,
} from '@/lib/play-offers';
import { PRODUCT_IDS } from '@/lib/products';

const MONTHLY = PRODUCT_IDS.proMonthly;
const YEARLY = PRODUCT_IDS.proYearly;
const OPAQUE_TOKEN = 'AeSj-this-is-a-play-offer-token-value-do-not-log';

const monthlyProduct = (overrides: PlayProductLike = {}): PlayProductLike => ({
  id: MONTHLY,
  productStatusAndroid: 'ok',
  ...overrides,
});

describe('Play subscription offer tokens', () => {
  it('returns null when Google Play sends empty offers', () => {
    const product = monthlyProduct({
      productStatusAndroid: 'ok',
      subscriptionOffers: [],
    });
    expect(offerTokenForSubscription(product, MONTHLY)).toBeNull();
    expect(inspectPlayOffers(product, MONTHLY)).toMatchObject({
      sku: MONTHLY,
      productStatus: 'ok',
      offerCount: 0,
      tokenAvailable: false,
      basePlanIds: [],
    });
  });

  it('inspects no-offers-available without treating it as a missing base plan', () => {
    const product = monthlyProduct({
      productStatusAndroid: 'no-offers-available',
      subscriptionOffers: [],
    });
    const inspection = inspectPlayOffers(product, MONTHLY);
    expect(offerTokenForSubscription(product, MONTHLY)).toBeNull();
    expect(inspection.productStatus).toBe('no-offers-available');
    expect(inspection.tokenAvailable).toBe(false);
    expect(missingOfferTokenMessage(inspection)).toMatch(/no eligible offer/);
    expect(missingOfferTokenMessage(inspection)).toMatch(MONTHLY);
    expect(missingOfferTokenMessage(inspection)).toMatch(/account or install/);
    expect(missingOfferTokenMessage(inspection)).not.toMatch(/Create a base plan/i);
    expect(formatPurchaseError(new BillingFailure({
      message: missingOfferTokenMessage(inspection),
      stage: 'products',
      code: 'no-offers-available',
    }))).not.toMatch(/Create a base plan/i);
  });

  it('reads a real Play base-plan id such as p1m', () => {
    expect(
      offerTokenForSubscription(
        monthlyProduct({
          subscriptionOffers: [
            {
              id: 'p1m',
              basePlanIdAndroid: 'p1m',
              offerTokenAndroid: OPAQUE_TOKEN,
            },
          ],
        }),
        MONTHLY,
      ),
    ).toBe(OPAQUE_TOKEN);
  });

  it('reads a yearly p1y base plan', () => {
    expect(
      offerTokenForSubscription(
        {
          id: YEARLY,
          productStatusAndroid: 'ok',
          subscriptionOffers: [
            {
              id: 'p1y',
              basePlanIdAndroid: 'p1y',
              offerTokenAndroid: 'yearly-token',
            },
          ],
        },
        YEARLY,
      ),
    ).toBe('yearly-token');
  });

  it('prefers the p1m base plan over a promotional offer on the monthly SKU', () => {
    expect(
      offerTokenForSubscription(
        monthlyProduct({
          subscriptionOffers: [
            {
              id: 'trial',
              basePlanIdAndroid: 'p1m',
              offerId: 'trial',
              offerTokenAndroid: 'promo-token',
            },
            {
              id: 'p1m',
              basePlanIdAndroid: 'p1m',
              offerTokenAndroid: 'base-token',
            },
          ],
        }),
        MONTHLY,
      ),
    ).toBe('base-token');
  });

  it('accepts a valid offerTokenAndroid when the offer id matches the SKU', () => {
    expect(
      offerTokenForSubscription(
        monthlyProduct({
          subscriptionOffers: [{ id: MONTHLY, offerTokenAndroid: 'offer-1' }],
        }),
        MONTHLY,
      ),
    ).toBe('offer-1');
  });

  it('falls back to a legacy subscriptionOfferDetailsAndroid offerToken', () => {
    expect(
      offerTokenForSubscription(
        monthlyProduct({
          subscriptionOffers: [],
          subscriptionOfferDetailsAndroid: [
            {
              offerToken: 'legacy-token',
              basePlanId: 'p1m',
            },
          ],
        }),
        MONTHLY,
      ),
    ).toBe('legacy-token');
  });

  it('keeps diagnostics redacted so offer tokens are never shown', () => {
    const product = monthlyProduct({
      productStatusAndroid: 'ok',
      subscriptionOffers: [
        {
          id: 'p1m',
          basePlanIdAndroid: 'p1m',
          offerTokenAndroid: OPAQUE_TOKEN,
        },
      ],
    });
    const inspection = inspectPlayOffers(product, MONTHLY);
    const diagnostic = formatPlayOfferDiagnostic(inspection);
    const logged = playOfferLogDetails(inspection);
    expect(inspection.tokenAvailable).toBe(true);
    expect(inspection.basePlanIds).toEqual(['p1m']);
    expect(diagnostic).toMatch(/SKU: studyflow_pro_monthly/);
    expect(diagnostic).toMatch(/Product status: ok/);
    expect(diagnostic).toMatch(/Offers: 1/);
    expect(diagnostic).toMatch(/Offer token: present/);
    expect(diagnostic).toMatch(/Base plans: p1m/);
    expect(diagnostic).not.toContain(OPAQUE_TOKEN);
    expect(JSON.stringify(logged)).not.toContain(OPAQUE_TOKEN);
    expect(logged.offerReady).toBe(true);

    const snapshot = recordBillingDiagnostic({
      stage: 'products',
      sku: inspection.sku,
      productStatus: inspection.productStatus,
      offerCount: inspection.offerCount,
      tokenAvailable: inspection.tokenAvailable,
      basePlanIds: inspection.basePlanIds,
      message: formatPlayOfferDiagnostic(inspection),
      configured: true,
    });
    const text = formatBillingDiagnostic(snapshot);
    expect(text).toMatch(/SKU: studyflow_pro_monthly/);
    expect(text).toMatch(/Product status: ok/);
    expect(text).toMatch(/Offers: 1/);
    expect(text).toMatch(/Offer token: present/);
    expect(text).toMatch(/Base plans: p1m/);
    expect(text).not.toContain(OPAQUE_TOKEN);
    expect(text).toMatch(/never includes API keys or offer tokens/);
  });
});
