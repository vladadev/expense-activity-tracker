import React, { useState } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { categoryShades } from '../../utils/categoryColor';
import CategoryTile, { Glyph } from './CategoryTile';
import { font } from '../../theme/scale';

// Two rows of four, always. The household's most used categories, the chosen
// one among them, and — when there are more than eight — a last cell that
// opens the rest. However many categories a household makes, the form stays
// this tall: the full list grows in a sheet of its own, never here.

const GAP = 6;
const HEIGHT = 76;

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP, minHeight: HEIGHT * 2 + GAP },
  cell: {
    height: HEIGHT,
    borderRadius: 14,
    borderWidth: 1.5,
    paddingHorizontal: 3,
    paddingTop: 6,
    paddingBottom: 5,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  more: { borderStyle: 'dashed', backgroundColor: 'transparent' },
  moreIcon: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  name: { fontSize: 11.5, lineHeight: 13, textAlign: 'center' },
  badge: {
    position: 'absolute',
    top: 5,
    right: 5,
    width: 16,
    height: 16,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export default function CategoryGrid({ shown, more, value, categories, onPick, onMore, moreLabel }) {
  const { theme } = useTheme();
  const [width, setWidth] = useState(0);
  const cell = width ? (width - GAP * 3) / 4 : 0;
  const quiet = theme.isDark ? theme.border : '#EFEAE0';

  return (
    <View style={styles.grid} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {cell > 0 &&
        shown.map((name) => {
          const on = name === value;
          const { ink, tint } = categoryShades(name, categories, theme.isDark);
          return (
            <Pressable
              key={name}
              onPress={() => onPick(name)}
              style={[styles.cell, { width: cell, borderColor: on ? ink : quiet, backgroundColor: on ? tint : 'transparent' }]}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              accessibilityLabel={name}
            >
              <CategoryTile name={name} categories={categories} size={32} solid={on} />
              <Text numberOfLines={2} style={[styles.name, { color: theme.text, fontFamily: on ? font.bodySemiBold : font.body }]}>
                {name}
              </Text>
              {on && (
                <View style={[styles.badge, { backgroundColor: theme.primary }]}>
                  <Glyph name="check" size={11} color="#FFFFFF" strokeWidth={3} />
                </View>
              )}
            </Pressable>
          );
        })}
      {cell > 0 && more > 0 && (
        <Pressable
          onPress={onMore}
          style={[styles.cell, styles.more, { width: cell, borderColor: theme.isDark ? theme.border : '#D6D0C2' }]}
          accessibilityRole="button"
        >
          <View style={[styles.moreIcon, { backgroundColor: quiet }]}>
            <Glyph name="grid" size={16} color={theme.textSecondary} />
          </View>
          <Text style={[styles.name, { color: theme.textSecondary, fontFamily: font.bodySemiBold }]}>{moreLabel}</Text>
        </Pressable>
      )}
    </View>
  );
}
