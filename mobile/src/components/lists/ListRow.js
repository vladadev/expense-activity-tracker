import { View, Text, Pressable, StyleSheet } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { useSettings } from '../../context/SettingsContext';
import Money from '../AmountText';
import ListIcon from './ListIcon';
import { font, tabular } from '../../theme/scale';

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 66, paddingVertical: 8, paddingLeft: 12, paddingRight: 14 },
  middle: { flex: 1, minWidth: 0 },
  name: { fontFamily: font.display, fontSize: 16.5, lineHeight: 21 },
  preview: { fontFamily: font.body, fontSize: 13, lineHeight: 18, marginTop: 2 },
  right: { alignItems: 'flex-end' },
  count: { fontFamily: font.display, fontSize: 18, ...tabular },
  sum: { fontFamily: font.body, fontSize: 12, marginTop: 1, ...tabular },
});

// One list on the Lists home: its colour and ring, its name, the first few
// things in it, how many are waiting and — on the wish list — roughly what
// they cost. The whole row opens the list.

export default function ListRow({ list, lists, summary, scope, onPress, onLongPress, onPressOut, last }) {
  const { theme } = useTheme();
  const { t } = useSettings();
  const preview = summary.preview.join(', ');
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      onPressOut={onPressOut}
      delayLongPress={300}
      style={({ pressed }) => [
        styles.row,
        !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border },
        pressed && { backgroundColor: theme.isDark ? '#1E2A25' : '#F7F5F0' },
      ]}
      accessibilityRole="button"
      accessibilityLabel={`${list.name}, ${t('lists.waitingCount', { count: summary.open })}`}
    >
      <ListIcon list={list} lists={lists} size={42} progress={summary.total ? summary.progress : 0} />
      <View style={styles.middle}>
        <Text style={[styles.name, { color: theme.text }]} numberOfLines={1}>
          {list.name}
        </Text>
        <Text style={[styles.preview, { color: theme.textSecondary }]} numberOfLines={1}>
          {preview ||
            (summary.done > 0
              ? t(scope === 'todo' ? 'lists.allDone' : 'lists.allBought', { count: summary.done })
              : t(scope === 'todo' ? 'lists.emptyTodoList' : 'lists.emptyList'))}
          {summary.more > 0 && <Text style={{ color: theme.isDark ? '#6F8078' : '#8D948E' }}>{`  +${summary.more}`}</Text>}
        </Text>
      </View>
      <View style={styles.right}>
        <Text style={[styles.count, { color: theme.text }]}>{summary.open}</Text>
        {scope !== 'todo' && summary.sum && (
          <Money value={summary.sum.amount} currency={summary.sum.currency} prefix="≈ " style={[styles.sum, { color: theme.textSecondary }]} />
        )}
      </View>
    </Pressable>
  );
}
