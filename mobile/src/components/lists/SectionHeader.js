import { View, Text, Pressable, StyleSheet } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { useSettings } from '../../context/SettingsContext';
import Money from '../AmountText';
import { Glyph } from '../category/CategoryTile';
import { font, tabular, HIT } from '../../theme/scale';

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: HIT, paddingHorizontal: 6, marginTop: 14 },
  name: { fontFamily: font.bodySemiBold, fontSize: 12.5, letterSpacing: 1.1, textTransform: 'uppercase', flexShrink: 1 },
  count: { fontFamily: font.body, fontSize: 12, ...tabular },
  line: { flex: 1, height: StyleSheet.hairlineWidth, marginHorizontal: 4 },
  sum: { fontFamily: font.body, fontSize: 12, ...tabular },
  // While an item is carried over it: lit, with what letting go does.
  drop: { borderRadius: 12, borderWidth: 1.5, paddingHorizontal: 10 },
  dropText: { fontFamily: font.bodySemiBold, fontSize: 12.5 },
});

// A section inside an open list — what a subfolder used to be. One line:
// its name, how many wait, a hairline, roughly what they cost, and a chevron
// that says whether it is folded. A tap folds it; a long press opens its menu.

export default function SectionHeader({ section, collapsed, scope, onPress, onLongPress, dropHere = false }) {
  const { theme } = useTheme();
  const { t } = useSettings();
  const quiet = theme.isDark ? '#6F8078' : '#8D948E';
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={300}
      style={[
        styles.row,
        dropHere && [styles.drop, { backgroundColor: theme.isDark ? 'rgba(61,190,155,0.16)' : '#D7EDE6', borderColor: theme.primary }],
      ]}
      accessibilityRole="button"
      accessibilityState={{ expanded: !collapsed }}
      accessibilityLabel={`${section.name}, ${section.count}`}
    >
      <Text style={[styles.name, { color: theme.text }]} numberOfLines={1}>
        {section.name}
      </Text>
      <Text style={[styles.count, { color: quiet }]}>{section.count}</Text>
      <View style={[styles.line, { backgroundColor: dropHere ? 'transparent' : theme.border }]} />
      {dropHere ? (
        <Text style={[styles.dropText, { color: theme.primary }]}>{t('lists.dropHere')}</Text>
      ) : null}
      {!dropHere && scope !== 'todo' && section.sum && (
        <Money value={section.sum.amount} currency={section.sum.currency} prefix="≈ " style={[styles.sum, { color: theme.textSecondary }]} />
      )}
      {!dropHere && <Glyph name={collapsed ? 'chev' : 'down'} size={15} color={theme.textSecondary} strokeWidth={2.2} />}
    </Pressable>
  );
}
