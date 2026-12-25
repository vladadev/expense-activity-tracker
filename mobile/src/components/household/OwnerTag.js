import { View, Text, StyleSheet } from 'react-native';
import { useSettings } from '../../context/SettingsContext';
import { useTheme } from '../../context/ThemeContext';
import { Glyph } from '../category/CategoryTile';
import { tint } from '../money/parts';
import { font } from '../../theme/scale';

const styles = StyleSheet.create({
  tag: { flexDirection: 'row', alignItems: 'center', gap: 4, height: 26, paddingHorizontal: 10, borderRadius: 13 },
  text: { fontFamily: font.bodySemiBold, fontSize: 12.5 },
});

export const amber = (theme) => (theme.isDark ? '#E9B96A' : '#92500B');

// Beside whoever decides who is a member.
export default function OwnerTag() {
  const { theme } = useTheme();
  const { t } = useSettings();
  const color = amber(theme);
  return (
    <View style={[styles.tag, { backgroundColor: theme.isDark ? tint(color, 0.16) : '#FDF0D5' }]}>
      <Glyph name="crown" size={14} color={color} strokeWidth={2} />
      <Text style={[styles.text, { color }]}>{t('household.owner')}</Text>
    </View>
  );
}
