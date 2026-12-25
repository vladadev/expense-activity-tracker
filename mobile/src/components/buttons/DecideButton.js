import { ActivityIndicator, Pressable, Text, View, StyleSheet } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { Glyph } from '../category/CategoryTile';
import { tint } from '../money/parts';
import { button, font } from '../../theme/scale';

const styles = StyleSheet.create({
  base: { height: button.decide.height, borderRadius: button.decide.radius, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8, paddingHorizontal: 16 },
  text: { fontFamily: font.display, fontSize: 16 },
  row: { flexDirection: 'row', gap: 10 },
});

// Kind two: finishes what was started — save, confirm, give up. Full width at
// the bottom of a form or sheet; filled to go ahead, outlined to step back.
// `tone="danger"` is for the one that cannot be taken back (leaving).
export default function DecideButton({ label, onPress, filled = true, tone, disabled = false, busy = false, grow = 1, icon, accessibilityLabel, style }) {
  const { theme } = useTheme();
  const accent = tone === 'danger' ? theme.danger : theme.primary;
  const onFill = theme.isDark && tone !== 'danger' ? '#06201A' : '#FFFFFF';
  const fg = filled ? onFill : accent;
  const blocked = disabled || busy;
  return (
    <Pressable
      onPress={onPress}
      disabled={blocked}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || label}
      accessibilityState={{ disabled: blocked, busy }}
      style={({ pressed }) => [
        styles.base,
        { flex: grow },
        filled
          ? { backgroundColor: accent }
          : { backgroundColor: theme.surface, borderWidth: 1.5, borderColor: tint(accent, 0.55) },
        pressed && (filled ? { opacity: 0.85 } : { backgroundColor: tint(accent, theme.isDark ? 0.18 : 0.1) }),
        disabled && !busy && { opacity: 0.4 },
        style,
      ]}
    >
      {busy && <ActivityIndicator size="small" color={fg} />}
      {!busy && !!icon && <Glyph name={icon} size={18} color={fg} strokeWidth={2.2} />}
      <Text style={[styles.text, { color: fg }]}>{label}</Text>
    </Pressable>
  );
}

// Cancel and go ahead, side by side: the one that goes ahead is twice as wide.
export function DecideBar({ children, style }) {
  return <View style={[styles.row, style]}>{children}</View>;
}
