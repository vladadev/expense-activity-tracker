import { Text, View, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';
import { font } from '../theme/scale';

const ICONS = { danger: 'alert-circle-outline', good: 'checkmark' };

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 6, marginTop: 6, marginHorizontal: 4 },
  icon: { marginTop: 1 },
  text: { flex: 1, fontFamily: font.body, fontSize: 13, lineHeight: 18 },
  said: { fontFamily: font.bodySemiBold },
});

// One line under a field: what it asks for, that it is satisfied (`good`), or
// what is wrong (`danger`).
export default function FieldLine({ text, tone }) {
  const { theme } = useTheme();
  if (!text) return null;
  const color = tone === 'danger' ? theme.danger : tone === 'good' ? theme.primary : theme.textSecondary;
  return (
    <View style={styles.row} accessibilityLiveRegion={tone === 'danger' ? 'polite' : 'none'}>
      {!!tone && <Ionicons name={ICONS[tone]} size={15} color={color} style={styles.icon} />}
      <Text style={[styles.text, !!tone && styles.said, { color }]}>{text}</Text>
    </View>
  );
}
