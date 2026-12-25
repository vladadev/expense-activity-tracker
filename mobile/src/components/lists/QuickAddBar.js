import { useMemo, useRef, useState } from 'react';
import { View, Text, TextInput, Pressable, StyleSheet } from 'react-native';
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useTheme } from '../../context/ThemeContext';
import { useSettings } from '../../context/SettingsContext';
import { useCategories } from '../../context/CategoriesContext';
import { useWishlistItems } from '../../context/WishlistItemsContext';
import { useHouseholds } from '../../context/HouseholdContext';
import { useToast } from '../Toast';
import { shadesFor } from '../../utils/categoryColor';
import { listColor } from '../../utils/listLook';
import { parseQuickAdd, reminderChoices } from '../../utils/quickAdd';
import { MAX, saveRefused } from '../../utils/refused';
import { resolveTarget, targetLabel, isPendingId } from '../../utils/listModel';
import { restoreTarget, restoreOnSubmit } from '../../utils/listHistory';
import useListHistory from '../../utils/useListHistory';
import { formatTime } from '../../i18n/dateFormat';
import { Glyph } from '../category/CategoryTile';
import { font, tabular } from '../../theme/scale';
import ListIcon from './ListIcon';
import { whenText } from './SoonList';

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: 12, paddingTop: 6, paddingBottom: 8 },
  above: { gap: 6, marginBottom: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingHorizontal: 4 },
  chip: { height: 30, borderRadius: 15, flexDirection: 'row', alignItems: 'center', gap: 6, paddingLeft: 10, paddingRight: 4 },
  chipText: { fontFamily: font.bodySemiBold, fontSize: 12.5, maxWidth: 190, ...tabular },
  chipX: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
  suggest: { borderRadius: 16, overflow: 'hidden' },
  suggestRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, paddingHorizontal: 14 },
  suggestText: { flex: 1, fontFamily: font.body, fontSize: 14.5 },
  suggestCount: { fontFamily: font.body, fontSize: 12.5, ...tabular },
  bar: { height: 54, borderRadius: 27, flexDirection: 'row', alignItems: 'center', paddingLeft: 6, paddingRight: 6, gap: 4 },
  target: { height: 40, borderRadius: 20, flexDirection: 'row', alignItems: 'center', gap: 6, paddingLeft: 5, paddingRight: 9, maxWidth: '46%' },
  targetText: { fontFamily: font.bodySemiBold, fontSize: 13, flexShrink: 1 },
  input: { flex: 1, height: 52, fontFamily: font.body, fontSize: 15, paddingHorizontal: 8 },
  round: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
});

function Chip({ text, color, background, onRemove, removeLabel, icon }) {
  return (
    <View style={[styles.chip, { backgroundColor: background }]}>
      {!!icon && <Glyph name={icon} size={14} color={color} strokeWidth={2.2} />}
      <Text style={[styles.chipText, { color }]} numberOfLines={1}>
        {text}
      </Text>
      <Pressable onPress={onRemove} hitSlop={8} style={styles.chipX} accessibilityRole="button" accessibilityLabel={removeLabel}>
        <Glyph name="x" size={13} color={color} strokeWidth={2.4} />
      </Pressable>
    </View>
  );
}

// The bar at the bottom of Lists: type a line, it goes into the chosen list
// without opening it. "Tiganj 28 cm 3200" becomes Tiganj 28 cm at 3.200 RSD;
// a link becomes the item's link. Enter adds and keeps the keyboard up, so
// several go in a row. While typing, what this list has had before is offered.

export default function QuickAddBar({ scope, target, onPickTarget, onOpen, onNewList }) {
  const { theme } = useTheme();
  const { t, language, formatAmount, currency: homeCurrency } = useSettings();
  const { wishlistCategories, todoCategories } = useCategories();
  const { addItem, togglePurchased } = useWishlistItems();
  const { activeId } = useHouseholds();
  const toast = useToast();
  const input = useRef(null);

  const categories = scope === 'todo' ? todoCategories : wishlistCategories;
  const lists = useMemo(() => categories.filter((c) => !c.parent), [categories]);
  const resolved = resolveTarget(categories, target);
  const { listItems, suggestFor } = useListHistory(activeId, resolved?.list._id ?? null);

  const [text, setText] = useState('');
  const [focused, setFocused] = useState(false);
  const [pricesOff, setPricesOff] = useState(false);
  const [reminder, setReminder] = useState(null);
  const [choosingTime, setChoosingTime] = useState(false);

  const read = parseQuickAdd(text, { prices: scope !== 'todo' && !pricesOff });
  // A number with no currency after it is in the app's own currency.
  const parsed = read.price != null && !read.currency ? { ...read, currency: homeCurrency } : read;
  const hasText = parsed.title.length > 0;
  const suggestions = focused && resolved ? suggestFor(text, listItems.filter((i) => !i.purchased)) : [];

  const shades = resolved ? shadesFor(listColor(resolved.list, lists), theme.isDark) : null;
  const surface = theme.isDark ? theme.surface : '#FFFFFF';
  const quietGreen = theme.isDark ? 'rgba(61,190,155,0.16)' : '#E2F1EC';

  function reset() {
    setText('');
    setPricesOff(false);
    setReminder(null);
    setChoosingTime(false);
  }

  function announce(promise) {
    const label = targetLabel(categories, target);
    const opened = target;
    toast.added(t('lists.addedTo', { where: label }), () => onOpen(opened));
    promise.catch((err) => {
      if (!err?.queued) toast.error(saveRefused(err, t));
    });
  }

  function submit() {
    if (!hasText) return;
    // Said before it is sent, while the text is still in the bar.
    if (parsed.title.length > MAX.title) {
      toast.error(t('invalid.long', { max: MAX.title }));
      return;
    }
    if (!resolved) {
      // No list yet: make one, and what was typed goes into it once it
      // exists. It used to be dropped, so the first thing ever typed on an
      // empty Lists tab vanished.
      onNewList?.({
        payload: {
          title: parsed.title,
          price: parsed.price,
          currency: parsed.price != null ? parsed.currency : null,
          link: parsed.link || '',
          reminderEnabled: !!reminder,
          reminderAt: reminder ? reminder.toISOString() : null,
        },
        done: reset,
      });
      return;
    }
    const category = resolved.section ? resolved.section._id : resolved.list._id;
    // A list made offline is refused on replay under its stand-in id, and the
    // queue would drop what was added to it without a word.
    if (isPendingId(category)) {
      toast.error(t('lists.listStillSaving'));
      return;
    }
    const back = restoreOnSubmit(parsed, reminder, listItems);
    if (back) {
      reset();
      announce(togglePurchased(back));
      return;
    }
    const payload = {
      category,
      title: parsed.title,
      price: parsed.price,
      currency: parsed.price != null ? parsed.currency : null,
      link: parsed.link || '',
      reminderEnabled: !!reminder,
      reminderAt: reminder ? reminder.toISOString() : null,
    };
    reset();
    announce(addItem(payload));
  }

  function pickSuggestion(suggestion) {
    if (!resolved) return;
    if (isPendingId(resolved.section ? resolved.section._id : resolved.list._id)) {
      toast.error(t('lists.listStillSaving'));
      return;
    }
    const bought = restoreTarget(suggestion, listItems);
    reset();
    if (bought) {
      announce(togglePurchased(bought));
      return;
    }
    announce(
      addItem({
        category: resolved.section ? resolved.section._id : resolved.list._id,
        title: suggestion.title,
        price: suggestion.price ?? null,
        currency: suggestion.price != null ? suggestion.currency : null,
        link: suggestion.link || '',
        notes: suggestion.notes || '',
      })
    );
  }

  function chooseDay() {
    setChoosingTime(false);
    const start = reminder || new Date(Date.now() + 60 * 60 * 1000);
    DateTimePickerAndroid.open({
      value: start,
      mode: 'date',
      minimumDate: new Date(),
      onChange: (event, day) => {
        if (event.type !== 'set' || !day) return;
        DateTimePickerAndroid.open({
          value: start,
          mode: 'time',
          is24Hour: true,
          onChange: (e, time) => {
            if (e.type !== 'set' || !time) return;
            const at = new Date(day);
            at.setHours(time.getHours(), time.getMinutes(), 0, 0);
            setReminder(at);
          },
        });
      },
    });
  }

  const chips = [];
  if (parsed.price != null) {
    chips.push(
      <Chip
        key="price"
        icon="tag"
        text={formatAmount(parsed.price, parsed.currency)}
        color={theme.primary}
        background={quietGreen}
        onRemove={() => setPricesOff(true)}
        removeLabel={t('lists.notAPrice')}
      />
    );
  }
  if (parsed.link) {
    chips.push(
      <Chip
        key="link"
        icon="link"
        text={parsed.link.replace(/^https?:\/\/(www\.)?/i, '')}
        color={theme.primary}
        background={quietGreen}
        onRemove={() => setText((v) => v.replace(parsed.link, '').replace(/\s+/g, ' ').trim())}
        removeLabel={t('lists.removeChip')}
      />
    );
  }
  if (reminder) {
    chips.push(
      <Chip
        key="reminder"
        icon="bell"
        text={whenText(reminder, new Date(), t, language)}
        color={theme.primary}
        background={quietGreen}
        onRemove={() => setReminder(null)}
        removeLabel={t('lists.removeChip')}
      />
    );
  }

  const times = choosingTime ? reminderChoices(new Date()) : [];

  return (
    <View style={styles.wrap}>
      {(chips.length > 0 || suggestions.length > 0 || choosingTime) && (
        <View style={styles.above}>
          {suggestions.length > 0 && (
            <View style={[styles.suggest, { backgroundColor: surface }]}>
              {suggestions.map((s, i) => (
                <Pressable
                  key={s.title}
                  onPress={() => pickSuggestion(s)}
                  style={({ pressed }) => [
                    styles.suggestRow,
                    i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.border },
                    pressed && { backgroundColor: quietGreen },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={t('lists.addSuggestion', { title: s.title })}
                >
                  <Glyph name="repeat" size={16} color={theme.textSecondary} />
                  <Text style={[styles.suggestText, { color: theme.text }]} numberOfLines={1}>
                    {s.title}
                  </Text>
                  <Text style={[styles.suggestCount, { color: theme.textSecondary }]}>{`${s.count}×`}</Text>
                </Pressable>
              ))}
            </View>
          )}
          {choosingTime && (
            <View style={styles.chips}>
              {times.map((choice) => (
                <Pressable
                  key={choice.key}
                  onPress={() => {
                    setReminder(choice.at);
                    setChoosingTime(false);
                  }}
                  hitSlop={9}
                  style={[styles.chip, { backgroundColor: surface, paddingRight: 12 }]}
                  accessibilityRole="button"
                >
                  <Text style={[styles.chipText, { color: theme.text }]}>
                    {t(choice.key === 'tonight' ? 'lists.tonightAt' : 'lists.tomorrowMorningAt', { time: formatTime(choice.at) })}
                  </Text>
                </Pressable>
              ))}
              <Pressable onPress={chooseDay} hitSlop={9} style={[styles.chip, { backgroundColor: surface, paddingRight: 12 }]} accessibilityRole="button">
                <Glyph name="clock" size={14} color={theme.text} />
                <Text style={[styles.chipText, { color: theme.text }]}>{t('lists.chooseDay')}</Text>
              </Pressable>
            </View>
          )}
          {chips.length > 0 && <View style={styles.chips}>{chips}</View>}
        </View>
      )}

      <View
        style={[
          styles.bar,
          {
            backgroundColor: surface,
            borderWidth: focused ? 1.5 : 1,
            borderColor: focused ? theme.primary : theme.isDark ? theme.border : '#DCD8CD',
          },
        ]}
      >
        <Pressable
          onPress={resolved ? onPickTarget : () => onNewList?.()}
          style={[styles.target, { backgroundColor: shades ? shades.tint : quietGreen }]}
          accessibilityRole="button"
          accessibilityLabel={resolved ? t('lists.addingTo', { where: targetLabel(categories, target) }) : t('lists.newList')}
        >
          {resolved ? (
            <ListIcon list={resolved.list} lists={lists} size={30} />
          ) : (
            <View style={[styles.round, { width: 30, height: 30 }]}>
              <Glyph name="plus" size={16} color={theme.primary} strokeWidth={2.4} />
            </View>
          )}
          <Text style={[styles.targetText, { color: shades ? shades.ink : theme.primary }]} numberOfLines={1}>
            {resolved ? (resolved.section ? `${resolved.list.name} · ${resolved.section.name}` : resolved.list.name) : t('lists.newList')}
          </Text>
          <Glyph name="down" size={14} color={shades ? shades.ink : theme.primary} strokeWidth={2.4} />
        </Pressable>

        <TextInput
          ref={input}
          value={text}
          onChangeText={(v) => {
            setText(v);
            if (!v.trim()) setPricesOff(false);
          }}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onSubmitEditing={submit}
          submitBehavior="submit"
          returnKeyType="done"
          placeholder={t(scope === 'todo' ? 'lists.addTaskPlaceholder' : 'lists.addThingPlaceholder')}
          placeholderTextColor={theme.textSecondary}
          style={[styles.input, { color: theme.text }]}
          accessibilityLabel={t(scope === 'todo' ? 'lists.addTaskPlaceholder' : 'lists.addThingPlaceholder')}
        />

        {scope === 'todo' && (
          <Pressable
            onPress={() => setChoosingTime((v) => !v)}
            style={[styles.round, reminder && { backgroundColor: quietGreen }]}
            accessibilityRole="button"
            accessibilityLabel={t('lists.remindMe')}
            accessibilityState={{ expanded: choosingTime }}
          >
            <Glyph name="bell" size={20} color={reminder || choosingTime ? theme.primary : theme.textSecondary} />
          </Pressable>
        )}
        <Pressable
          onPress={hasText ? submit : () => input.current?.focus()}
          style={[styles.round, { backgroundColor: hasText ? theme.primary : theme.isDark ? '#2A3A34' : '#BFD3CC' }]}
          accessibilityRole="button"
          accessibilityLabel={t('lists.add')}
        >
          <Glyph name={hasText ? 'arrow' : 'plus'} size={19} color="#FFFFFF" strokeWidth={2.4} />
        </Pressable>
      </View>
    </View>
  );
}
