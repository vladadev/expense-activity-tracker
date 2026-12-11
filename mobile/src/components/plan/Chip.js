import React from 'react';
import { Text, Pressable, StyleSheet } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { type } from '../../theme/scale';

const styles = StyleSheet.create({
  chip: { minHeight: 36, paddingHorizontal: 12, borderRadius: 18, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  text: { ...type.secondary, fontSize: 13 },
  on: { fontWeight: '600' },
});

// One answer among a few, in the plan form's rows of time and reminder.
export default function Chip({ label, on, onPress }) {
  const { theme } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: !!on }}
      hitSlop={{ top: 6, bottom: 6 }}
      style={[styles.chip, { borderColor: on ? theme.primary : theme.border, backgroundColor: on ? theme.primaryLight : 'transparent' }]}
    >
      <Text style={[styles.text, { color: on ? (theme.isDark ? theme.text : theme.primary) : theme.textSecondary }, on && styles.on]}>
        {label}
      </Text>
    </Pressable>
  );
}

