import { useEffect, useState } from 'react';
import { Image, Platform, StyleSheet, Text, View } from 'react-native';

import { nativeAdUnitId } from '@/lib/ad-config';
import { useAds } from '@/providers/ads-provider';
import { useTheme } from '@/providers/theme-provider';

type NativeAdModule = typeof import('react-native-google-mobile-ads');
type LoadedNativeAd = Awaited<ReturnType<NativeAdModule['NativeAd']['createForAdRequest']>>;

export function NativeAdSlot() {
  const { adsEnabled } = useAds();
  const { colors } = useTheme();
  const [ad, setAd] = useState<LoadedNativeAd | null>(null);
  const [ads, setAds] = useState<NativeAdModule | null>(null);

  useEffect(() => {
    if (!adsEnabled || Platform.OS === 'web') return;

    let cancelled = false;
    let loaded: LoadedNativeAd | null = null;

    void (async () => {
      try {
        const module = await import('react-native-google-mobile-ads');
        loaded = await module.NativeAd.createForAdRequest(nativeAdUnitId(Platform.OS), {
          requestNonPersonalizedAdsOnly: true,
        });
        if (cancelled) {
          loaded.destroy();
          return;
        }
        setAds(module);
        setAd(loaded);
      } catch {
        loaded?.destroy();
      }
    })();

    return () => {
      cancelled = true;
      loaded?.destroy();
    };
  }, [adsEnabled]);

  if (!adsEnabled || !ad || !ads) return null;

  const { NativeAdView, NativeAsset, NativeAssetType } = ads;

  return (
    <View style={[styles.wrap, { borderColor: colors.border, backgroundColor: colors.card }]} accessibilityLabel="Advertisement">
      <Text style={[styles.badge, { color: colors.mutedText }]}>Ad</Text>
      <NativeAdView nativeAd={ad} style={styles.ad}>
        <View style={styles.row}>
          {ad.icon?.url ? (
            <NativeAsset assetType={NativeAssetType.ICON}>
              <Image source={{ uri: ad.icon.url }} style={styles.icon} />
            </NativeAsset>
          ) : null}
          <View style={{ flex: 1, gap: 4 }}>
            <NativeAsset assetType={NativeAssetType.HEADLINE}>
              <Text style={[styles.headline, { color: colors.text }]} numberOfLines={2}>
                {ad.headline}
              </Text>
            </NativeAsset>
            {ad.advertiser ? (
              <NativeAsset assetType={NativeAssetType.ADVERTISER}>
                <Text style={{ color: colors.mutedText, fontSize: 12 }} numberOfLines={1}>
                  {ad.advertiser}
                </Text>
              </NativeAsset>
            ) : null}
          </View>
        </View>
        {ad.body ? (
          <NativeAsset assetType={NativeAssetType.BODY}>
            <Text style={{ color: colors.secondaryText, marginTop: 8, lineHeight: 20 }} numberOfLines={3}>
              {ad.body}
            </Text>
          </NativeAsset>
        ) : null}
        {ad.callToAction ? (
          <NativeAsset assetType={NativeAssetType.CALL_TO_ACTION}>
            <View style={[styles.cta, { backgroundColor: colors.accent }]}>
              <Text style={{ color: colors.accentText, fontWeight: '800' }}>{ad.callToAction}</Text>
            </View>
          </NativeAsset>
        ) : null}
      </NativeAdView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { borderWidth: 1, borderRadius: 14, padding: 12, marginTop: 10 },
  badge: { fontSize: 11, fontWeight: '800', letterSpacing: 0.6, marginBottom: 8 },
  ad: { gap: 4 },
  row: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  icon: { width: 40, height: 40, borderRadius: 8 },
  headline: { fontSize: 15, fontWeight: '800' },
  cta: {
    alignSelf: 'flex-start',
    marginTop: 10,
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
