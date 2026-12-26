import { View, Text, StyleSheet } from 'react-native';
import { useTheme } from '../context/ThemeContext';
import { font } from '../theme/scale';

const styles = StyleSheet.create({
  point: { flexDirection: 'row', gap: 10, marginBottom: 7 },
  dot: { width: 4, height: 4, borderRadius: 2, marginTop: 8 },
  text: { flex: 1, fontFamily: font.body, fontSize: 14, lineHeight: 20 },
});

// What will happen, one line each, before somebody is asked to confirm it.
export default function Points({ lines }) {
  const { theme } = useTheme();
  return lines.map((line) => (
    <View key={line} style={styles.point}>
      <View style={[styles.dot, { backgroundColor: theme.primary }]} />
      <Text style={[styles.text, { color: theme.text }]}>{line}</Text>
    </View>
  ));
}
