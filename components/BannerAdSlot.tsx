import { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { BannerAd, BannerAdSize } from 'react-native-google-mobile-ads';

import { bannerAdUnitId } from '@/lib/ad-config';
import { logAppEvent } from '@/lib/diagnostics';
import { useAds } from '@/providers/ads-provider';

const MAX_BANNER_RETRIES = 3;

export function BannerAdSlot({ hidden = false }: { hidden?: boolean }) {
  const { adsEnabled, adsReady } = useAds();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (retryTimer.current) clearTimeout(retryTimer.current);
    };
  }, []);

  if (!adsEnabled || failed || hidden || Platform.OS === 'web' || !adsReady) return null;

  const unitId = bannerAdUnitId(Platform.OS);

  return (
    <View style={styles.wrap}>
      <BannerAd
        key={`banner-${attempt}`}
        unitId={unitId}
        size={BannerAdSize.ANCHORED_ADAPTIVE_BANNER}
        requestOptions={{}}
        onAdLoaded={() => {
          logAppEvent('ads', 'banner_loaded', { attempt });
        }}
        onAdFailedToLoad={(error) => {
          const details = error as Error & { code?: unknown };
          logAppEvent('ads', 'banner_failed', {
            attempt,
            code: String(details.code ?? ''),
            message: String(details.message ?? '').slice(0, 120),
          });
          if (attempt + 1 >= MAX_BANNER_RETRIES) {
            setFailed(true);
            return;
          }
          if (retryTimer.current) clearTimeout(retryTimer.current);
          retryTimer.current = setTimeout(() => setAttempt((value) => value + 1), 4_000 * (attempt + 1));
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', marginTop: 12, minHeight: 50 },
});
