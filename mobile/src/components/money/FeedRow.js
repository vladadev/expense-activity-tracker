import { memo, useMemo } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';
import { useSettings } from '../../context/SettingsContext';
import CategoryTile from '../category/CategoryTile';
import Money from '../AmountText';
import { Initial, savingsGold, tint } from './parts';
import { space, radius, type, font, tabular } from '../../theme/scale';

// One line of Money's list. What it is shows as a tile — the category's own
// icon and colour for spending, an arrow for income, a jar for savings — and
// whose it is as an initial, rather than the coloured edge the rows had.
function FeedRow({ row, first, last, categories, jarLabel, personColor, onPress, onLongPress, plainSub = false }) {
  const { theme } = useTheme();
  const { t } = useSettings();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const gold = savingsGold(theme);
  const e = row.raw;

  let tile;
  let title;
  let sub = row.subtitle;
  let color = theme.text;
  let prefix;
  if (row.type === 'expense') {
    tile = <CategoryTile name={e.category} categories={categories} size={38} />;
    title = e.category;
    prefix = '−';
  } else if (row.type === 'income') {
    tile = (
      <View style={[styles.tile, { backgroundColor: tint(theme.success, 0.16) }]}>
        <Ionicons name="arrow-down" size={19} color={theme.success} />
      </View>
    );
    title = row.subtitle || t('finance.incomeEntry');
    sub = row.subtitle ? t('finance.incomeEntry') : null;
    color = theme.success;
    prefix = '+';
  } else {
    const out = e.direction === 'withdrawal';
    tile = (
      <View style={[styles.tile, { backgroundColor: tint(gold, out ? 0.1 : 0.18) }]}>
        <Ionicons name={out ? 'arrow-up' : 'arrow-down'} size={17} color={out ? theme.textSecondary : gold} />
      </View>
    );
    title = jarLabel(e);
    sub = plainSub ? row.subtitle : [t(out ? 'jar.withdrawKind' : 'jar.depositKind'), row.subtitle].filter(Boolean).join(' · ');
    color = out ? theme.textSecondary : gold;
    prefix = out ? '−' : '';
  }

  const waiting = e.pending ? 'unsent.waits' : e.waits === 'delete' ? 'unsent.waitsDelete' : e.waits ? 'unsent.waitsChange' : null;
  if (waiting) sub = [t(waiting), sub].filter(Boolean).join(' · ');

  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => [
        styles.row,
        first && styles.first,
        last && styles.last,
        !first && styles.divided,
        pressed && { opacity: 0.6 },
      ]}
    >
      {tile}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.title} numberOfLines={1}>{title}</Text>
        <View style={styles.subRow}>
          {row.owner ? <Initial name={row.owner} color={personColor(row.owner)} size={16} /> : null}
          {sub ? <Text style={styles.sub} numberOfLines={1}>{sub}</Text> : null}
        </View>
      </View>
      <Money value={row.amount} currency={row.currency} prefix={prefix} style={[styles.amount, { color }]} numberOfLines={1} />
    </Pressable>
  );
}

export default memo(FeedRow);

function createStyles(theme) {
  return StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.sm + 4,
      minHeight: 60,
      paddingVertical: space.sm,
      paddingHorizontal: space.sm + 4,
      backgroundColor: theme.surface,
      borderLeftWidth: theme.isDark ? 1 : 0,
      borderRightWidth: theme.isDark ? 1 : 0,
      borderColor: theme.border,
    },
    first: { borderTopLeftRadius: radius.card, borderTopRightRadius: radius.card, borderTopWidth: theme.isDark ? 1 : 0 },
    last: { borderBottomLeftRadius: radius.card, borderBottomRightRadius: radius.card, borderBottomWidth: theme.isDark ? 1 : 0 },
    divided: { borderTopWidth: 1, borderTopColor: theme.isDark ? theme.border : theme.background },
    tile: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
    title: { ...type.bodyStrong, color: theme.text },
    subRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 1, minHeight: 18 },
    sub: { ...type.secondary, fontSize: 12, color: theme.textSecondary, flexShrink: 1 },
    amount: { fontFamily: font.display, fontSize: 16, lineHeight: 20, ...tabular, maxWidth: 140 },
  });
}

