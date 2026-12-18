import { View, Text, Pressable, StyleSheet } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { useSettings } from '../../context/SettingsContext';
import { usePersonColor, usePersonName } from '../../context/PersonColorsContext';
import Money from '../AmountText';
import { Glyph } from '../category/CategoryTile';
import { font, tabular } from '../../theme/scale';
import { whenText } from './SoonList';

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 54, paddingVertical: 8, paddingLeft: 14, paddingRight: 14 },
  box: { width: 24, height: 24, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  middle: { flex: 1, minWidth: 0 },
  title: { fontFamily: font.body, fontSize: 15, lineHeight: 20 },
  meta: { fontFamily: font.body, fontSize: 12.5, lineHeight: 17, marginTop: 1 },
  fresh: { fontFamily: font.bodySemiBold, fontSize: 10.5, letterSpacing: 0.9 },
  right: { alignItems: 'flex-end', gap: 4 },
  price: { fontFamily: font.display, fontSize: 15, ...tabular },
  when: { fontFamily: font.body, fontSize: 12.5, ...tabular },
  avatar: { width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: font.bodySemiBold, fontSize: 10.5, color: '#FFFFFF' },
});

function host(link) {
  return String(link || '')
    .replace(/^https?:\/\/(www\.)?/i, '')
    .replace(/^www\./i, '')
    .split('/')[0];
}

// One thing on an open list. The box ticks it (a circle on a wish list, a
// square for a task); a ticked one is struck through for a moment before it
// moves to "Kupljeno", so a slip of the thumb can be taken back. On the right:
// the price, or when a task is due; and whose it is, in their colour.
// In "Kupljeno" (`bought`), the line under the name says who bought it, when.

export default function ItemRow({ item, scope, fresh = false, ticked = false, bought = false, onToggle, onPress, onLongPress, onPressOut, last }) {
  const { theme } = useTheme();
  const { t, language } = useSettings();
  const colorOf = usePersonColor();
  const nameOf = usePersonName();
  const done = ticked || bought;
  const now = new Date();

  const adder = nameOf(item.addedBy);
  let meta;
  if (bought) {
    const who = nameOf(item.purchasedBy);
    const when = item.purchasedAt ? whenText(new Date(item.purchasedAt), now, t, language) : '';
    // Under "Kupljeno" the verb is already said; the name and the time are
    // what is new, and Serbian would need the buyer's gender for the verb.
    meta = [who, when].filter(Boolean).join(' · ');
  } else {
    meta = item.notes ? item.notes.split('\n')[0] : host(item.link);
  }

  const due = scope === 'todo' && !bought && item.reminderEnabled && item.reminderAt ? new Date(item.reminderAt) : null;
  const urgent = due && due < new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const quiet = theme.isDark ? '#6F8078' : '#8D948E';

  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      onPressOut={onPressOut}
      delayLongPress={300}
      style={({ pressed }) => [
        styles.row,
        !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border },
        fresh && { backgroundColor: theme.isDark ? 'rgba(61,190,155,0.12)' : '#E9F6F1' },
        pressed && { backgroundColor: theme.isDark ? '#1E2A25' : '#F7F5F0' },
      ]}
      accessibilityRole="button"
    >
      <Pressable
        onPress={onToggle}
        hitSlop={12}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: done }}
        accessibilityLabel={item.title}
      >
        <View
          style={[
            styles.box,
            { borderRadius: scope === 'todo' ? 7 : 12 },
            done ? { backgroundColor: theme.primary, borderColor: theme.primary } : { borderColor: theme.isDark ? '#55645D' : '#B7BDB6' },
          ]}
        >
          {done && <Glyph name="check" size={15} color="#FFFFFF" strokeWidth={3} />}
        </View>
      </Pressable>

      <View style={styles.middle}>
        <Text
          style={[
            styles.title,
            { color: done ? quiet : theme.text },
            done && { textDecorationLine: 'line-through' },
          ]}
          numberOfLines={2}
        >
          {item.title}
        </Text>
        {(!!meta || fresh) && (
          <Text style={[styles.meta, { color: theme.textSecondary }]} numberOfLines={1}>
            {fresh && <Text style={[styles.fresh, { color: theme.primary }]}>{`${t('lists.justNow')}  `}</Text>}
            {meta}
          </Text>
        )}
      </View>

      <View style={styles.right}>
        {scope !== 'todo' && item.price != null && (
          <Money value={item.price} currency={item.currency} style={[styles.price, { color: done ? quiet : theme.text }]} />
        )}
        {due && (
          <Text style={[styles.when, { color: urgent ? theme.danger : theme.textSecondary }]}>{whenText(due, now, t, language)}</Text>
        )}
        {!!adder && !bought && (
          <View style={[styles.avatar, { backgroundColor: colorOf(adder) }]} accessibilityLabel={adder}>
            <Text style={styles.avatarText}>{adder.slice(0, 1).toUpperCase()}</Text>
          </View>
        )}
      </View>
    </Pressable>
  );
}
