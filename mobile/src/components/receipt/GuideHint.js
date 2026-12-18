import { View, Text, StyleSheet } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { space, type } from '../../theme/scale';

const styles = StyleSheet.create({
  wrap: { marginHorizontal: space.md, marginTop: space.sm + 2, paddingVertical: 9, paddingHorizontal: 12, borderRadius: 12 },
  arrow: { position: 'absolute', width: 11, height: 11, transform: [{ rotate: '45deg' }] },
  text: { ...type.secondary },
});

// A short note on the first expense only, in the flow of the receipt rather
// than floating over it: nothing is dimmed, nothing has to be closed, and it
// cannot end up covering the thing it points at. The opposite of the paper it
// sits on, so it stands out by day and by night: dark on light paper, light
// on dark.
export default function GuideHint({ children, arrowLeft = 28, arrow = true, style }) {
  const { theme } = useTheme();
  const bg = theme.isDark ? '#D9EFE6' : '#14201C';
  const ink = theme.isDark ? '#0B1A15' : '#F4F2EC';
  return (
    <View style={[styles.wrap, { backgroundColor: bg }, style]} accessibilityRole="text">
      {arrow && <View style={[styles.arrow, { backgroundColor: bg }, { top: -5, left: arrowLeft, marginLeft: typeof arrowLeft === 'string' ? -5 : 0 }]} />}
      <Text style={[styles.text, { color: ink }]}>{children}</Text>
    </View>
  );
}
