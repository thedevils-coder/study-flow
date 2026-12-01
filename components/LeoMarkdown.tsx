import React from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { parseLeoMarkdown, splitInlineMarkdown } from '@/lib/leo-markdown';
import { useTheme } from '@/providers/theme-provider';

function Inline({ text, color, accent }: { text: string; color: string; accent: string }) {
  const parts = splitInlineMarkdown(text);
  return (
    <Text style={{ color, lineHeight: 22, fontSize: 16 }}>
      {parts.map((part, index) => {
        if (part.bold) {
          return (
            <Text key={index} style={{ fontWeight: '800' }}>
              {part.text}
            </Text>
          );
        }
        if (part.code) {
          return (
            <Text key={index} style={{ fontFamily: 'monospace', color: accent }}>
              {part.text}
            </Text>
          );
        }
        return <Text key={index}>{part.text}</Text>;
      })}
    </Text>
  );
}

export function LeoMarkdown({ text }: { text: string }) {
  const { colors } = useTheme();
  const blocks = parseLeoMarkdown(text);
  if (!blocks.length) {
    return <Text style={{ color: colors.text, lineHeight: 22, fontSize: 16 }}>{text}</Text>;
  }
  return (
    <View style={{ gap: 8 }}>
      {blocks.map((block, index) => {
        if (block.type === 'h') {
          return (
            <Text
              key={index}
              style={{
                color: colors.text,
                fontWeight: '800',
                fontSize: block.level === 1 ? 20 : block.level === 2 ? 18 : 16,
              }}
            >
              {block.text}
            </Text>
          );
        }
        if (block.type === 'code') {
          return (
            <Text
              key={index}
              selectable
              style={{
                color: colors.text,
                backgroundColor: colors.accentSoft,
                padding: 10,
                borderRadius: 10,
                fontFamily: 'monospace',
                fontSize: 13,
              }}
            >
              {block.text}
            </Text>
          );
        }
        if (block.type === 'li') {
          return (
            <View key={index} style={styles.row}>
              <Text style={{ color: colors.text, fontWeight: '800', width: 22 }}>
                {block.ordered ? `${block.index}.` : '•'}
              </Text>
              <View style={{ flex: 1 }}>
                <Inline text={block.text} color={colors.text} accent={colors.accent} />
              </View>
            </View>
          );
        }
        if (block.type === 'table') {
          return (
            <View key={index} style={{ borderWidth: 1, borderColor: colors.border, borderRadius: 10, overflow: 'hidden' }}>
              <View style={[styles.tableRow, { backgroundColor: colors.accentSoft }]}>
                {block.headers.map((cell, cellIndex) => (
                  <Text key={`${cell}-${cellIndex}`} style={[styles.cell, { color: colors.text, fontWeight: '800' }]}>
                    {cell}
                  </Text>
                ))}
              </View>
              {block.rows.map((row, rowIndex) => (
                <View key={rowIndex} style={styles.tableRow}>
                  {row.map((cell, cellIndex) => (
                    <Text key={cellIndex} style={[styles.cell, { color: colors.text }]}>
                      {cell}
                    </Text>
                  ))}
                </View>
              ))}
            </View>
          );
        }
        const link = block.text.match(/https?:\/\/\S+/);
        if (link) {
          return (
            <Pressable key={index} onPress={() => void Linking.openURL(link[0])}>
              <Inline text={block.text} color={colors.text} accent={colors.accent} />
            </Pressable>
          );
        }
        return <Inline key={index} text={block.text} color={colors.text} accent={colors.accent} />;
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  tableRow: { flexDirection: 'row', paddingHorizontal: 8, paddingVertical: 6, gap: 8 },
  cell: { flex: 1, fontSize: 13 },
});
