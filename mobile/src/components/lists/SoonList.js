import { View, Text, Pressable, StyleSheet } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { useSettings } from '../../context/SettingsContext';
import { formatShortDateTime, formatTime } from '../../i18n/dateFormat';
import { Glyph } from '../category/CategoryTile';
import { font, HIT } from '../../theme/scale';

const styles = StyleSheet.create({
  wrap: { marginBottom: 14 },
  head: { flexDirection: 'row', alignItems: 'baseline', gap: 8, paddingHorizontal: 4, paddingBottom: 8 },
  heading: { fontFamily: font.display, fontSize: 15 },
  headCount: { fontFamily: font.body, fontSize: 13 },
  card: { borderRadius: 18, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: HIT + 6, paddingVertical: 8, paddingHorizontal: 14 },
  box: { width: 24, height: 24, borderRadius: 7, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  middle: { flex: 1, minWidth: 0 },
  title: { fontFamily: font.body, fontSize: 15, lineHeight: 20 },
  meta: { fontFamily: font.body, fontSize: 12.5, marginTop: 2 },
});

// "Uskoro" at the top of To-Do: every task with a reminder, from every list,
// soonest first. The box ticks it off where it stands; red is today or late.

export function whenText(date, now, t, language) {
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfTomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const startOfDayAfter = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 2);
  const startOfYesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (date >= startOfYesterday && date < startOfToday) return t('lists.yesterdayAt', { time: formatTime(date) });
  if (date >= startOfToday && date < startOfTomorrow) return t('lists.todayAt', { time: formatTime(date) });
  if (date >= startOfTomorrow && date < startOfDayAfter) return t('lists.tomorrowAt', { time: formatTime(date) });
  return formatShortDateTime(date, language);
}

export function TaskBox({ done, onPress, label }) {
  const { theme } = useTheme();
  return (
    <Pressable onPress={onPress} hitSlop={12} accessibilityRole="checkbox" accessibilityState={{ checked: done }} accessibilityLabel={label}>
      <View
        style={[
          styles.box,
          done
            ? { backgroundColor: theme.primary, borderColor: theme.primary }
            : { borderColor: theme.isDark ? '#55645D' : '#B7BDB6' },
        ]}
      >
        {done && <Glyph name="check" size={15} color="#FFFFFF" strokeWidth={3} />}
      </View>
    </Pressable>
  );
}

export default function SoonList({ tasks, now, onToggle, onPress }) {
  const { theme } = useTheme();
  const { t, language } = useSettings();
  if (tasks.length === 0) return null;
  return (
    <View style={styles.wrap}>
      <View style={styles.head}>
        <Text style={[styles.heading, { color: theme.text }]}>{t('lists.soon')}</Text>
        <Text style={[styles.headCount, { color: theme.textSecondary }]}>{tasks.length}</Text>
      </View>
      <View style={[styles.card, { backgroundColor: theme.surface }]}>
        {tasks.map(({ item, listName, urgent }, i) => (
          <Pressable
            key={item._id}
            onPress={() => onPress(item)}
            style={[styles.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.border }]}
            accessibilityRole="button"
          >
            <TaskBox done={false} onPress={() => onToggle(item)} label={item.title} />
            <View style={styles.middle}>
              <Text style={[styles.title, { color: theme.text }]} numberOfLines={1}>
                {item.title}
              </Text>
              <Text style={[styles.meta, { color: urgent ? theme.danger : theme.textSecondary }]} numberOfLines={1}>
                {`${whenText(new Date(item.reminderAt), now, t, language)} · ${listName}`}
              </Text>
            </View>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
