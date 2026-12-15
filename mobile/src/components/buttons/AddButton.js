import { Pressable, Text, StyleSheet } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { Glyph } from '../category/CategoryTile';
import { tint } from '../money/parts';
import { button, font } from '../../theme/scale';

const styles = StyleSheet.create({
  base: { height: button.add.height, borderRadius: button.add.radius, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center' },
  text: { fontFamily: font.display, fontSize: 15 },
  float: { elevation: 6, shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } },
});

// Kind one: starts something new — opens a form or a sheet. Short, an icon and
// a word, at the right edge. Filled for what a screen is mostly for, outlined
// for the other; never more than two side by side.
export default function AddButton({ label, onPress, filled = false, icon = 'plus', floating = false, disabled = false, accessibilityLabel, style }) {
  const { theme } = useTheme();
  const onFill = theme.isDark ? '#06201A' : '#FFFFFF';
  const fg = filled ? onFill : theme.primary;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || label}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        styles.base,
        filled
          ? { backgroundColor: theme.primary, paddingLeft: icon ? 14 : 18, paddingRight: 18 }
          : { backgroundColor: theme.surface, borderWidth: 1.5, borderColor: tint(theme.primary, 0.55), paddingLeft: icon ? 13 : 16, paddingRight: 16 },
        floating && styles.float,
        pressed && (filled ? { opacity: 0.85 } : { backgroundColor: tint(theme.primary, theme.isDark ? 0.18 : 0.1) }),
        disabled && { opacity: 0.4 },
        style,
      ]}
    >
      {!!icon && <Glyph name={icon} size={18} color={fg} strokeWidth={2.2} />}
      <Text style={[styles.text, { color: fg }]}>{label}</Text>
    </Pressable>
  );
}
