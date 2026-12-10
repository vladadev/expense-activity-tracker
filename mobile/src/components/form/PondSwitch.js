import React, { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet } from 'react-native';
import { useTheme } from '../../context/ThemeContext';

const styles = StyleSheet.create({
  track: { padding: 3, justifyContent: 'center' },
  knob: { backgroundColor: '#FFFFFF', elevation: 2 },
});

// A two-state choice drawn in the app's own colours. Android's Switch wears
// the system's accent and its own shape, which on this form would be the one
// control that looks like it came from somewhere else.
export default function PondSwitch({ value, onChange, label, width = 46, height = 28 }) {
  const { theme } = useTheme();
  const knob = height - 6;
  const travel = width - knob - 6;
  const x = useRef(new Animated.Value(value ? travel : 0)).current;

  useEffect(() => {
    Animated.timing(x, { toValue: value ? travel : 0, duration: 160, useNativeDriver: true }).start();
  }, [value, travel, x]);

  return (
    <Pressable
      onPress={() => onChange(!value)}
      hitSlop={10}
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      accessibilityLabel={label}
      style={[styles.track, { width, height, borderRadius: height / 2, backgroundColor: value ? theme.primary : theme.border }]}
    >
      <Animated.View style={[styles.knob, { width: knob, height: knob, borderRadius: knob / 2, transform: [{ translateX: x }] }]} />
    </Pressable>
  );
}
