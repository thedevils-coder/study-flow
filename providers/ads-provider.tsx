import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';

import { adTestDeviceIds, interstitialAdUnitId, isTestAdsBuild, usingGoogleTestAds } from '@/lib/ad-config';
import { AD_CONSENT_TIMEOUT_MS, resolvedCanRequestAds, shouldRequestAdsAfterConsent } from '@/lib/ad-runtime';
import { AD_INTERSTITIAL_COOLDOWN_MS, canShowInterstitial, canShowNavigationInterstitial } from '@/lib/ads-policy';
import { withTimeout } from '@/lib/async-timeout';
import { logAppEvent } from '@/lib/diagnostics';
import { shouldShowAds } from '@/lib/plans';
import { useAuth } from '@/providers/auth-provider';

type AdsModule = typeof import('react-native-google-mobile-ads');
type InterstitialAd = ReturnType<AdsModule['InterstitialAd']['createForAdRequest']>;

type AdsContextValue = {
  adsEnabled: boolean;
  adsReady: boolean;
  adsPaused: boolean;
  maybeShowInterstitial: (eventKey?: string) => void;
  maybeShowNavigationInterstitial: (input: {
    path: string;
    previousPath: string | null;
    isFirstPath: boolean;
    isBack: boolean;
    eligible: boolean;
  }) => void;
  setAdsPauseReason: (reason: string, paused: boolean) => void;
};

const AdsContext = createContext<AdsContextValue | null>(null);
const INTERSTITIAL_RETRY_MS = 8_000;
const MAX_INTERSTITIAL_RETRIES = 3;

const fallbackAds: AdsContextValue = {
  adsEnabled: false,
  adsReady: false,
  adsPaused: false,
  maybeShowInterstitial: () => undefined,
  maybeShowNavigationInterstitial: () => undefined,
  setAdsPauseReason: () => undefined,
};

export function AdsProvider({ children }: { children: React.ReactNode }) {
  const { session } = useAuth();
  const adsEnabled = shouldShowAds(session);
  const [adsReady, setAdsReady] = useState(false);
  const [adsPaused, setAdsPaused] = useState(false);
  const lastInterstitial = useRef(0);
  const lastAttempt = useRef(0);
  const seenEvents = useRef(new Set<string>());
  const interstitialRef = useRef<InterstitialAd | null>(null);
  const loadedRef = useRef(false);
  const showingRef = useRef(false);
  const adsModuleRef = useRef<AdsModule | null>(null);
  const cancelledRef = useRef(false);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryCountRef = useRef(0);
  const pauseReasons = useRef(new Set<string>());
  const appActiveRef = useRef(AppState.currentState === 'active');

  const clearRetry = useCallback(() => {
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
  }, []);

  const setAdsPauseReason = useCallback((reason: string, paused: boolean) => {
    const key = reason.trim();
    if (!key) return;
    if (paused) pauseReasons.current.add(key);
    else pauseReasons.current.delete(key);
    setAdsPaused(pauseReasons.current.size > 0);
  }, []);

  const loadInterstitial = useCallback(() => {
    const ads = adsModuleRef.current;
    if (!ads || cancelledRef.current) return;
    loadedRef.current = false;
    const unitId = interstitialAdUnitId(Platform.OS);
    logAppEvent('ads', 'interstitial_load_start', {
      configured: Boolean(unitId),
      test: usingGoogleTestAds(Platform.OS),
      unitSuffix: unitId.slice(-6),
    });
    const interstitial = ads.InterstitialAd.createForAdRequest(unitId, {});
    interstitial.addAdEventListener(ads.AdEventType.LOADED, () => {
      loadedRef.current = true;
      retryCountRef.current = 0;
      logAppEvent('ads', 'interstitial_loaded');
    });
    interstitial.addAdEventListener(ads.AdEventType.CLOSED, () => {
      loadedRef.current = false;
      showingRef.current = false;
      interstitialRef.current = null;
      retryCountRef.current = 0;
      loadInterstitial();
    });
    interstitial.addAdEventListener(ads.AdEventType.ERROR, (error) => {
      loadedRef.current = false;
      showingRef.current = false;
      const details = error as Error & { code?: unknown };
      logAppEvent('ads', 'interstitial_failed', {
        code: String(details.code ?? ''),
        message: String(details.message ?? '').slice(0, 120),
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
    const sub = AppState.addEventListener('change', (state) => {
      appActiveRef.current = state === 'active';
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    cancelledRef.current = false;
    setAdsReady(false);
    showingRef.current = false;
    if (!adsEnabled || Platform.OS === 'web') {
      interstitialRef.current = null;
      loadedRef.current = false;
      return;
    }

    void (async () => {
      try {
        const ads = await import('react-native-google-mobile-ads');
        adsModuleRef.current = ads;
        const usingTestAds = isTestAdsBuild() && usingGoogleTestAds(Platform.OS);
        const testDevices = adTestDeviceIds();
        let consentEstablished = false;
        let sdkCanRequestAds = false;
        try {
          const consentOptions = usingTestAds
            ? {
                debugGeography: ads.AdsConsentDebugGeography.OTHER,
                testDeviceIdentifiers: testDevices,
              }
            : {};
          await withTimeout(ads.AdsConsent.requestInfoUpdate(consentOptions), AD_CONSENT_TIMEOUT_MS, 'consent_info_timeout');
          const consent = await withTimeout(ads.AdsConsent.gatherConsent(), AD_CONSENT_TIMEOUT_MS, 'consent_timeout');
          sdkCanRequestAds = consent.canRequestAds !== false;
          consentEstablished = true;
          logAppEvent('ads', 'consent', {
            canRequestAds: sdkCanRequestAds,
            status: String(consent.status ?? ''),
            usingTestAds,
            consentEstablished,
            debugGeography: usingTestAds ? 'OTHER' : 'none',
          });
        } catch (error) {
          logAppEvent('ads', 'consent_failed', {
            message: error instanceof Error ? error.message : 'consent_error',
            usingTestAds,
            consentEstablished: false,
          });
        }
        const canRequestAds = resolvedCanRequestAds({ consentEstablished, sdkCanRequestAds });

        if (testDevices.length) {
          await ads.default().setRequestConfiguration({
            testDeviceIdentifiers: testDevices,
          });
        }
        const init = await ads.default().initialize();
        logAppEvent('ads', 'initialized', {
          adapterCount: Array.isArray(init) ? init.length : undefined,
          usingTestAds,
          testDeviceCount: testDevices.length,
          canRequestAds,
        });
        if (cancelledRef.current) return;
        const allow = shouldRequestAdsAfterConsent({ canRequestAds });
        if (!allow) {
          logAppEvent('ads', 'blocked_by_consent', { usingTestAds, consentEstablished, canRequestAds });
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
      showingRef.current = false;
      setAdsReady(false);
    };
  }, [adsEnabled, clearRetry, loadInterstitial]);

  const showLoadedInterstitial = useCallback(
    (reason: string) => {
      if (!adsEnabled || Platform.OS === 'web') return;
      if (showingRef.current) {
        logAppEvent('ads', 'interstitial_gated', { reason: 'already_showing' });
        return;
      }
      const interstitial = interstitialRef.current;
      if (!interstitial || !loadedRef.current) {
        logAppEvent('ads', 'interstitial_not_ready', { reason });
        return;
      }
      showingRef.current = true;
      loadedRef.current = false;
      void interstitial
        .show()
        .then(() => {
          lastInterstitial.current = Date.now();
          logAppEvent('ads', 'interstitial_shown', { reason });
        })
        .catch((error) => {
          showingRef.current = false;
          logAppEvent('ads', 'interstitial_show_failed', {
            message: error instanceof Error ? error.message : 'show_error',
            reason,
          });
        });
    },
    [adsEnabled],
  );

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
      showLoadedInterstitial(key || 'event');
    },
    [adsEnabled, showLoadedInterstitial],
  );

  const maybeShowNavigationInterstitial = useCallback(
    (input: {
      path: string;
      previousPath: string | null;
      isFirstPath: boolean;
      isBack: boolean;
      eligible: boolean;
    }) => {
      const now = Date.now();
      const allowed = canShowNavigationInterstitial({
        adsEnabled,
        adsReady,
        paused: adsPaused || pauseReasons.current.size > 0,
        showing: showingRef.current,
        appActive: appActiveRef.current,
        now,
        lastShownAt: lastInterstitial.current,
        lastAttemptAt: lastAttempt.current,
        path: input.path,
        previousPath: input.previousPath,
        isFirstPath: input.isFirstPath,
        isBack: input.isBack,
        eligible: input.eligible,
      });
      lastAttempt.current = now;
      if (!allowed) {
        logAppEvent('ads', 'interstitial_gated', { path: input.path, reason: 'navigation' });
        return;
      }
      showLoadedInterstitial(`nav:${input.path}`);
    },
    [adsEnabled, adsPaused, adsReady, showLoadedInterstitial],
  );

  const value = useMemo(
    () => ({
      adsEnabled,
      adsReady,
      adsPaused,
      maybeShowInterstitial,
      maybeShowNavigationInterstitial,
      setAdsPauseReason,
    }),
    [adsEnabled, adsPaused, adsReady, maybeShowInterstitial, maybeShowNavigationInterstitial, setAdsPauseReason],
  );
  return <AdsContext.Provider value={value}>{children}</AdsContext.Provider>;
}

export function useAds() {
  return useContext(AdsContext) ?? fallbackAds;
}

export function useAdsPause(reason: string, paused: boolean) {
  const { setAdsPauseReason } = useAds();
  useEffect(() => {
    setAdsPauseReason(reason, paused);
    return () => setAdsPauseReason(reason, false);
  }, [paused, reason, setAdsPauseReason]);
}
