import { View, Text, Pressable, StyleSheet } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { tint as hexToRgba } from '../money/parts';
import { font } from '../../theme/scale';

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', gap: 3, padding: 3, borderRadius: 16 },
  seg: { flex: 1, minHeight: 48, borderRadius: 13, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 2, paddingVertical: 4 },
  label: { fontFamily: font.bodyMedium, fontSize: 13 },
  on: { fontFamily: font.bodySemiBold },
  sub: { fontFamily: font.body, fontSize: 11, marginTop: 1, fontVariant: ['tabular-nums'] },
});

// One answer among a few, every one of them in sight: the plan form's time and
// reminder. Each part says what it means underneath ("09:00", "pet 09:00"), so
// a choice is never a guess and nothing has to be scrolled to.
export default function Segments({ items, value, onChange, label }) {
  const { theme } = useTheme();
  const track = theme.isDark ? 'rgba(237,242,239,0.07)' : '#EEEAE0';
  return (
    <View style={[styles.bar, { backgroundColor: track }]} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {items.map((it) => {
        const on = it.key === value;
        const fg = on ? (theme.isDark ? theme.text : theme.primary) : theme.textSecondary;
        return (
          <Pressable
            key={it.key}
            onPress={() => onChange(it.key)}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            accessibilityLabel={it.sub ? `${it.label}, ${it.sub}` : it.label}
            style={({ pressed }) => [
              styles.seg,
              on &&
                (theme.isDark
                  ? { backgroundColor: hexToRgba(theme.primary, 0.18), borderWidth: 1, borderColor: hexToRgba(theme.primary, 0.7) }
                  : { backgroundColor: '#FFFFFF', elevation: 2, shadowColor: '#14201C', shadowOpacity: 0.15, shadowRadius: 3, shadowOffset: { width: 0, height: 1 } }),
              pressed && !on && { backgroundColor: theme.isDark ? 'rgba(237,242,239,0.06)' : 'rgba(20,32,28,0.05)' },
            ]}
          >
            <Text style={[styles.label, on && styles.on, { color: on ? fg : theme.text }]} numberOfLines={1} adjustsFontSizeToFit>
              {it.label}
            </Text>
            {!!it.sub && (
              <Text style={[styles.sub, { color: fg }]} numberOfLines={1} adjustsFontSizeToFit>
                {it.sub}
              </Text>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}
