import { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { BannerAd, BannerAdSize } from 'react-native-google-mobile-ads';

import { bannerAdUnitId, usingGoogleTestAds } from '@/lib/ad-config';
import { logAppEvent } from '@/lib/diagnostics';
import { useAds } from '@/providers/ads-provider';

const MAX_BANNER_RETRIES = 3;

export function BannerAdSlot({ hidden = false }: { hidden?: boolean }) {
  const { adsEnabled, adsReady } = useAds();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [slotWidth, setSlotWidth] = useState(0);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (retryTimer.current) clearTimeout(retryTimer.current);
    };
  }, []);

  if (!adsEnabled || failed || hidden || Platform.OS === 'web' || !adsReady) return null;

  const unitId = bannerAdUnitId(Platform.OS);
  const size = slotWidth > 0 && slotWidth < 320 ? BannerAdSize.BANNER : BannerAdSize.ANCHORED_ADAPTIVE_BANNER;

  return (
    <View
      style={styles.wrap}
      onLayout={(event) => {
        const width = Math.round(event.nativeEvent.layout.width);
        if (width > 0 && width !== slotWidth) setSlotWidth(width);
      }}
    >
      {slotWidth > 0 ? (
        <BannerAd
          key={`banner-${attempt}-${size}`}
          unitId={unitId}
          size={size}
          requestOptions={{}}
          onAdLoaded={() => {
            logAppEvent('ads', 'banner_loaded', { attempt, test: usingGoogleTestAds(Platform.OS), width: slotWidth });
          }}
          onAdFailedToLoad={(error) => {
            const details = error as Error & { code?: unknown };
            logAppEvent('ads', 'banner_failed', {
              attempt,
              code: String(details.code ?? ''),
              message: String(details.message ?? '').slice(0, 120),
              test: usingGoogleTestAds(Platform.OS),
              width: slotWidth,
            });
            if (attempt + 1 >= MAX_BANNER_RETRIES) {
              setFailed(true);
              return;
            }
            if (retryTimer.current) clearTimeout(retryTimer.current);
            retryTimer.current = setTimeout(() => setAttempt((value) => value + 1), 4_000 * (attempt + 1));
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', marginTop: 12, minHeight: 50, width: '100%' },
});
