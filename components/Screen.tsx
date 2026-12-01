import React from 'react';
import { ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';

import { BannerAdSlot } from '@/components/BannerAdSlot';
import { useTheme } from '@/providers/theme-provider';

export const TAB_SCREEN_EDGES: readonly Edge[] = ['top', 'left', 'right'];

export function Screen({
  children,
  scroll = true,
  style,
  contentStyle,
  edges,
  showBanner = true,
}: {
  children: React.ReactNode;
  scroll?: boolean;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  edges?: readonly Edge[];
  showBanner?: boolean;
}) {
  const { colors } = useTheme();
  const banner = showBanner ? <BannerAdSlot /> : null;
  return (
    <SafeAreaView
      edges={edges ? [...edges] : undefined}
      style={[styles.safe, { backgroundColor: colors.background }, style]}
    >
      {scroll ? (
        <ScrollView
          contentContainerStyle={[styles.content, contentStyle]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
        >
          {children}
          {banner}
        </ScrollView>
      ) : (
        <View style={[styles.content, styles.fill, contentStyle]}>
          {children}
          {banner}
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  fill: { flex: 1 },
  content: { padding: 20, paddingBottom: 24 },
});
