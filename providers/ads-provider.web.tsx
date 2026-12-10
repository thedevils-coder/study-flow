import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { shouldShowAds } from '@/lib/plans';
import { useAuth } from '@/providers/auth-provider';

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

export function AdsProvider({ children }: { children: React.ReactNode }) {
  const { session } = useAuth();
  const adsEnabled = shouldShowAds(session);
  const [adsPaused, setAdsPaused] = useState(false);
  const setAdsPauseReason = useCallback((_reason: string, paused: boolean) => {
    setAdsPaused(paused);
  }, []);
  const value = useMemo(
    () => ({
      adsEnabled,
      adsReady: false,
      adsPaused,
      maybeShowInterstitial: () => undefined,
      maybeShowNavigationInterstitial: () => undefined,
      setAdsPauseReason,
    }),
    [adsEnabled, adsPaused, setAdsPauseReason],
  );
  return <AdsContext.Provider value={value}>{children}</AdsContext.Provider>;
}

export function useAds() {
  return (
    useContext(AdsContext) ?? {
      adsEnabled: false,
      adsReady: false,
      adsPaused: false,
      maybeShowInterstitial: () => undefined,
      maybeShowNavigationInterstitial: () => undefined,
      setAdsPauseReason: () => undefined,
    }
  );
}

export function useAdsPause(reason: string, paused: boolean) {
  const { setAdsPauseReason } = useAds();
  useEffect(() => {
    setAdsPauseReason(reason, paused);
    return () => setAdsPauseReason(reason, false);
  }, [paused, reason, setAdsPauseReason]);
}
