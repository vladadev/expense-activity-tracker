import { Pressable, Text, StyleSheet } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { button, font } from '../../theme/scale';

const styles = StyleSheet.create({
  base: { minHeight: button.add.height, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' },
  text: { fontFamily: font.display, fontSize: 15 },
});

// The quiet way out beside a real button: only a word. Red when it takes
// something away, grey otherwise.
export default function TextButton({ label, onPress, danger = false, disabled = false, accessibilityLabel, style }) {
  const { theme } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || label}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [styles.base, (pressed || disabled) && { opacity: 0.5 }, style]}
    >
      <Text style={[styles.text, { color: danger ? theme.danger : theme.textSecondary }]}>{label}</Text>
    </Pressable>
  );
}
