import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef } from 'react';
import { Platform } from 'react-native';

import { interstitialAdUnitId } from '@/lib/ad-config';
import { AD_INTERSTITIAL_COOLDOWN_MS, canShowInterstitial } from '@/lib/ads-policy';
import { shouldShowAds } from '@/lib/plans';
import { useAuth } from '@/providers/auth-provider';

type AdsModule = typeof import('react-native-google-mobile-ads');
type InterstitialAd = ReturnType<AdsModule['InterstitialAd']['createForAdRequest']>;

type AdsContextValue = {
  adsEnabled: boolean;
  maybeShowInterstitial: (eventKey?: string) => void;
};

const AdsContext = createContext<AdsContextValue | null>(null);

export function AdsProvider({ children }: { children: React.ReactNode }) {
  const { session, tier } = useAuth();
  const adsEnabled = shouldShowAds(session, tier);
  const lastInterstitial = useRef(0);
  const seenEvents = useRef(new Set<string>());
  const interstitialRef = useRef<InterstitialAd | null>(null);
  const loadedRef = useRef(false);
  const adsModuleRef = useRef<AdsModule | null>(null);
  const cancelledRef = useRef(false);

  const loadInterstitial = useCallback(() => {
    const ads = adsModuleRef.current;
    if (!ads || cancelledRef.current) return;
    loadedRef.current = false;
    const interstitial = ads.InterstitialAd.createForAdRequest(interstitialAdUnitId(Platform.OS), {
      requestNonPersonalizedAdsOnly: true,
    });
    interstitial.addAdEventListener(ads.AdEventType.LOADED, () => {
      loadedRef.current = true;
    });
    interstitial.addAdEventListener(ads.AdEventType.CLOSED, () => {
      loadedRef.current = false;
      interstitialRef.current = null;
      loadInterstitial();
    });
    interstitial.addAdEventListener(ads.AdEventType.ERROR, () => {
      loadedRef.current = false;
    });
    interstitial.load();
    interstitialRef.current = interstitial;
  }, []);

  useEffect(() => {
    cancelledRef.current = false;
    if (!adsEnabled || Platform.OS === 'web') {
      interstitialRef.current = null;
      loadedRef.current = false;
      return;
    }

    void (async () => {
      try {
        const ads = await import('react-native-google-mobile-ads');
        adsModuleRef.current = ads;
        try {
          await ads.AdsConsent.requestInfoUpdate();
          await ads.AdsConsent.gatherConsent();
        } catch {
          // Consent form can fail offline; ads still request with whatever status Google returns.
        }
        await ads.default().initialize();
        if (cancelledRef.current) return;
        loadInterstitial();
      } catch {
        interstitialRef.current = null;
      }
    })();

    return () => {
      cancelledRef.current = true;
      interstitialRef.current = null;
      loadedRef.current = false;
    };
  }, [adsEnabled, loadInterstitial]);

  const maybeShowInterstitial = useCallback(
    (eventKey?: string) => {
      if (!adsEnabled || Platform.OS === 'web') return;
      const key = eventKey?.trim() ?? '';
      if (key && seenEvents.current.has(key)) return;
      const now = Date.now();
      const allowed = canShowInterstitial({
        adsEnabled,
        now,
        lastShownAt: lastInterstitial.current,
        cooldownMs: AD_INTERSTITIAL_COOLDOWN_MS,
        eventKey: key || `tick:${now}`,
        seenEventKeys: key ? seenEvents.current : new Set(),
      });
      if (key) seenEvents.current.add(key);
      if (!allowed) return;
      const interstitial = interstitialRef.current;
      if (!interstitial || !loadedRef.current) return;
      lastInterstitial.current = now;
      loadedRef.current = false;
      void interstitial.show().catch(() => undefined);
    },
    [adsEnabled],
  );

  const value = useMemo(() => ({ adsEnabled, maybeShowInterstitial }), [adsEnabled, maybeShowInterstitial]);
  return <AdsContext.Provider value={value}>{children}</AdsContext.Provider>;
}

export function useAds() {
  return useContext(AdsContext) ?? { adsEnabled: false, maybeShowInterstitial: () => undefined };
}
