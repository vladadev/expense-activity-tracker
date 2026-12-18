import { View, Text, Pressable, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';
import { useSettings } from '../../context/SettingsContext';
import { space, radius, font } from '../../theme/scale';

const styles = StyleSheet.create({
  hint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingVertical: 10,
    paddingLeft: 12,
    paddingRight: 6,
    borderRadius: radius.card,
    marginTop: 12,
  },
  arrow: { position: 'absolute', top: -6, left: 40, width: 12, height: 12, transform: [{ rotate: '45deg' }] },
  text: { flex: 1, fontFamily: font.body, fontSize: 13, lineHeight: 18 },
  strong: { fontFamily: font.bodySemiBold },
  close: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
});

// Shown under the first card of an open list until it is closed or an item is
// first carried: nothing on a row says it can be picked up, so this does,
// once. The same dark bubble as the one under the jars on Money.
export default function CarryHint({ onClose }) {
  const { theme } = useTheme();
  const { t } = useSettings();
  const bg = theme.isDark ? '#EDF2EF' : theme.text;
  return (
    <View style={[styles.hint, { backgroundColor: bg }]}>
      <View style={[styles.arrow, { backgroundColor: bg }]} />
      <Ionicons name="hand-left-outline" size={20} color={theme.isDark ? '#0B7A5E' : '#7FD9BE'} />
      <Text style={[styles.text, { color: theme.isDark ? '#06201A' : theme.surface }]}>
        <Text style={styles.strong}>{t('lists.carryHintStrong')}</Text>
        {` ${t('lists.carryHintRest')}`}
      </Text>
      <Pressable onPress={onClose} hitSlop={10} style={styles.close} accessibilityRole="button" accessibilityLabel={t('lists.carryHintClose')}>
        <Ionicons name="close" size={18} color={theme.isDark ? '#4B5B55' : '#C9D3CE'} />
      </Pressable>
    </View>
  );
}
