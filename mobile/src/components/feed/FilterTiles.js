import { View, Text, Pressable, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';
import { blend, tint } from '../money/parts';
import { font, tabular } from '../../theme/scale';

// Filters as tiles, in the same language as the category tiles on the expense
// form: each kind has its icon and its colour, and says how many it holds
// before you tap it. The chosen one is filled with its colour.

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8, paddingTop: 4, paddingBottom: 6 },
  tile: { flex: 1, minHeight: 82, borderRadius: 16, alignItems: 'center', justifyContent: 'center', paddingVertical: 8, gap: 3 },
  bubble: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', marginBottom: 1 },
  count: { fontFamily: font.display, fontSize: 18, lineHeight: 22, ...tabular },
  label: { fontFamily: font.bodySemiBold, fontSize: 11, lineHeight: 14 },
});

// filters: [{ key, label, icon, color }]; counts: { [key]: number }.
export default function FilterTiles({ filters, counts, value, onChange }) {
  const { theme } = useTheme();
  return (
    <View style={styles.row} accessibilityRole="tablist">
      {filters.map((f) => {
        const on = f.key === value;
        const n = counts?.[f.key] ?? 0;
        // By night the chosen tile is outlined in its colour rather than
        // filled, as the chosen half of the switches is: a lit block on a dark
        // screen is the loudest thing on it.
        const light = theme.isDark ? blend(f.color, '#FFFFFF', 0.6) : f.color;
        const chosen = theme.isDark
          ? { backgroundColor: tint(f.color, 0.22), borderWidth: 1.5, borderColor: light }
          : { backgroundColor: f.color };
        const idle = { backgroundColor: theme.surface, borderWidth: theme.isDark ? 1 : 0, borderColor: theme.border };
        const ink = on ? (theme.isDark ? light : '#FFFFFF') : theme.text;
        return (
          <Pressable
            key={f.key}
            onPress={() => onChange(f.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={`${f.label}, ${n}`}
            style={({ pressed }) => [styles.tile, on ? chosen : idle, !on && n === 0 && { opacity: 0.55 }, pressed && { opacity: 0.75 }]}
          >
            <View style={[styles.bubble, { backgroundColor: on ? (theme.isDark ? tint(f.color, 0.3) : 'rgba(255,255,255,0.22)') : tint(f.color, theme.isDark ? 0.22 : 0.14) }]}>
              <Ionicons name={f.icon} size={16} color={on ? ink : light} />
            </View>
            <Text style={[styles.count, { color: ink }]}>{n}</Text>
            <Text style={[styles.label, { color: on ? ink : theme.textSecondary }]} numberOfLines={1}>
              {f.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
