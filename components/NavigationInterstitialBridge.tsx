import { usePathname } from 'expo-router';
import { useEffect, useRef } from 'react';

import { isEligibleNavigationPath, isStackBackNavigation, normalizeNavigationPath } from '@/lib/ads-navigation';
import { useAds } from '@/providers/ads-provider';

export function NavigationInterstitialBridge() {
  const pathname = usePathname();
  const { maybeShowNavigationInterstitial } = useAds();
  const previousPath = useRef<string | null>(null);
  const firstPath = useRef(true);

  useEffect(() => {
    const path = normalizeNavigationPath(pathname);
    const previous = previousPath.current;
    const isFirstPath = firstPath.current;
    const isBack = isStackBackNavigation(previous, path);
    const eligible = isEligibleNavigationPath(path);

    if (isFirstPath) {
      firstPath.current = false;
      previousPath.current = path;
      return;
    }

    maybeShowNavigationInterstitial({
      path,
      previousPath: previous,
      isFirstPath,
      isBack,
      eligible,
    });
    previousPath.current = path;
  }, [maybeShowNavigationInterstitial, pathname]);

  return null;
}
