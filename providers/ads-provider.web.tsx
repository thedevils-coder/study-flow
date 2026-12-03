import React, { createContext, useContext, useMemo } from 'react';

import { shouldShowAds } from '@/lib/plans';
import { useAuth } from '@/providers/auth-provider';

type AdsContextValue = {
  adsEnabled: boolean;
  adsReady: boolean;
  maybeShowInterstitial: (eventKey?: string) => void;
};

const AdsContext = createContext<AdsContextValue | null>(null);

export function AdsProvider({ children }: { children: React.ReactNode }) {
  const { session, tier } = useAuth();
  const adsEnabled = shouldShowAds(session, tier);
  const value = useMemo(
    () => ({ adsEnabled, adsReady: false, maybeShowInterstitial: () => undefined }),
    [adsEnabled],
  );
  return <AdsContext.Provider value={value}>{children}</AdsContext.Provider>;
}

export function useAds() {
  return useContext(AdsContext) ?? { adsEnabled: false, adsReady: false, maybeShowInterstitial: () => undefined };
}
