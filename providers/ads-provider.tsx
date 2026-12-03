import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { interstitialAdUnitId } from '@/lib/ad-config';
import { AD_INTERSTITIAL_COOLDOWN_MS, canShowInterstitial } from '@/lib/ads-policy';
import { logAppEvent } from '@/lib/diagnostics';
import { shouldShowAds } from '@/lib/plans';
import { useAuth } from '@/providers/auth-provider';

type AdsModule = typeof import('react-native-google-mobile-ads');
type InterstitialAd = ReturnType<AdsModule['InterstitialAd']['createForAdRequest']>;

type AdsContextValue = {
  adsEnabled: boolean;
  adsReady: boolean;
  maybeShowInterstitial: (eventKey?: string) => void;
};

const AdsContext = createContext<AdsContextValue | null>(null);
const INTERSTITIAL_RETRY_MS = 8_000;
const MAX_INTERSTITIAL_RETRIES = 3;

export function AdsProvider({ children }: { children: React.ReactNode }) {
  const { session, tier } = useAuth();
  const adsEnabled = shouldShowAds(session, tier);
  const [adsReady, setAdsReady] = useState(false);
  const lastInterstitial = useRef(0);
  const seenEvents = useRef(new Set<string>());
  const interstitialRef = useRef<InterstitialAd | null>(null);
  const loadedRef = useRef(false);
  const adsModuleRef = useRef<AdsModule | null>(null);
  const cancelledRef = useRef(false);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryCountRef = useRef(0);

  const clearRetry = useCallback(() => {
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
  }, []);

  const loadInterstitial = useCallback(() => {
    const ads = adsModuleRef.current;
    if (!ads || cancelledRef.current) return;
    loadedRef.current = false;
    const unitId = interstitialAdUnitId(Platform.OS);
    logAppEvent('ads', 'interstitial_load_start', {
      configured: Boolean(unitId),
      test: unitId.includes('3940256099942544'),
    });
    const interstitial = ads.InterstitialAd.createForAdRequest(unitId, {});
    interstitial.addAdEventListener(ads.AdEventType.LOADED, () => {
      loadedRef.current = true;
      retryCountRef.current = 0;
      logAppEvent('ads', 'interstitial_loaded');
    });
    interstitial.addAdEventListener(ads.AdEventType.CLOSED, () => {
      loadedRef.current = false;
      interstitialRef.current = null;
      retryCountRef.current = 0;
      loadInterstitial();
    });
    interstitial.addAdEventListener(ads.AdEventType.ERROR, (error) => {
      loadedRef.current = false;
      logAppEvent('ads', 'interstitial_failed', {
        code: typeof error === 'object' && error && 'code' in error ? String((error as { code?: unknown }).code ?? '') : '',
        retry: retryCountRef.current,
      });
      if (cancelledRef.current || retryCountRef.current >= MAX_INTERSTITIAL_RETRIES) return;
      retryCountRef.current += 1;
      clearRetry();
      retryTimerRef.current = setTimeout(() => {
        if (!cancelledRef.current) loadInterstitial();
      }, INTERSTITIAL_RETRY_MS * retryCountRef.current);
    });
    interstitial.load();
    interstitialRef.current = interstitial;
  }, [clearRetry]);

  useEffect(() => {
    cancelledRef.current = false;
    setAdsReady(false);
    if (!adsEnabled || Platform.OS === 'web') {
      interstitialRef.current = null;
      loadedRef.current = false;
      return;
    }

    void (async () => {
      try {
        const ads = await import('react-native-google-mobile-ads');
        adsModuleRef.current = ads;
        let canRequestAds = true;
        try {
          await ads.AdsConsent.requestInfoUpdate();
          const consent = await ads.AdsConsent.gatherConsent();
          canRequestAds = consent.canRequestAds !== false;
          logAppEvent('ads', 'consent', { canRequestAds, status: String(consent.status ?? '') });
        } catch (error) {
          logAppEvent('ads', 'consent_failed', {
            message: error instanceof Error ? error.message : 'consent_error',
          });
        }
        const init = await ads.default().initialize();
        logAppEvent('ads', 'initialized', {
          adapterCount: Array.isArray(init) ? init.length : undefined,
        });
        if (cancelledRef.current) return;
        if (!canRequestAds) {
          logAppEvent('ads', 'blocked_by_consent');
          return;
        }
        setAdsReady(true);
        loadInterstitial();
      } catch (error) {
        interstitialRef.current = null;
        setAdsReady(false);
        logAppEvent('ads', 'init_failed', {
          message: error instanceof Error ? error.message : 'init_error',
        });
      }
    })();

    return () => {
      cancelledRef.current = true;
      clearRetry();
      interstitialRef.current = null;
      loadedRef.current = false;
      setAdsReady(false);
    };
  }, [adsEnabled, clearRetry, loadInterstitial]);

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
      if (!allowed) {
        logAppEvent('ads', 'interstitial_gated', { hasKey: Boolean(key) });
        return;
      }
      const interstitial = interstitialRef.current;
      if (!interstitial || !loadedRef.current) {
        logAppEvent('ads', 'interstitial_not_ready');
        return;
      }
      lastInterstitial.current = now;
      loadedRef.current = false;
      void interstitial.show().catch((error) => {
        logAppEvent('ads', 'interstitial_show_failed', {
          message: error instanceof Error ? error.message : 'show_error',
        });
      });
    },
    [adsEnabled],
  );

  const value = useMemo(
    () => ({ adsEnabled, adsReady, maybeShowInterstitial }),
    [adsEnabled, adsReady, maybeShowInterstitial],
  );
  return <AdsContext.Provider value={value}>{children}</AdsContext.Provider>;
}

export function useAds() {
  return useContext(AdsContext) ?? { adsEnabled: false, adsReady: false, maybeShowInterstitial: () => undefined };
}
