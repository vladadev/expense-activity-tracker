import { useEffect, useMemo, useState } from 'react';
import { View, Text, Pressable, TextInput, StyleSheet, Platform } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import client from '../../api/client';
import { useTheme } from '../../context/ThemeContext';
import { useSettings } from '../../context/SettingsContext';
import { useDataEvents } from '../../context/DataEventsContext';
import { useToast } from '../Toast';
import Sheet from '../lists/Sheet';
import AmountField from '../form/AmountField';
import { CURRENCIES } from '../../config/categories';
import { cleanAmount } from '../../utils/amountInput';
import { lastAmount, quickAmounts } from '../../utils/jars';
import { localDateString } from '../../utils/money';
import { formatLongDate } from '../../i18n/dateFormat';
import { JarGlyph, Plain, savingsGold, tint } from './parts';
import { space, radius, type, font, HIT, tabular } from '../../theme/scale';

// Putting money in a jar, or taking it out: the amount, and nothing else
// unless you want to change something.
//
// It opens from a jar, so whose jar and which way are already known; the
// keyboard is up, and "like last time" fills in what went in last. A sheet
// rather than a form screen, so the jar stays in sight behind it and the
// balance it changes is what you come back to.
//
// The same sheet opens an existing entry to change it.
export default function JarSheet({ visible, onClose, jars, entries, startKey, startDirection = 'deposit', entry }) {
  const { theme } = useTheme();
  const { t, language, currency: defaultCurrency, formatPlain } = useSettings();
  const { emit } = useDataEvents();
  const toast = useToast();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const gold = savingsGold(theme);

  const [key, setKey] = useState(startKey);
  const [direction, setDirection] = useState(startDirection);
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState(defaultCurrency);
  const [date, setDate] = useState(new Date());
  const [note, setNote] = useState('');
  const [noteOpen, setNoteOpen] = useState(false);
  const [picking, setPicking] = useState(false);
  const [datePicking, setDatePicking] = useState(false);
  const [saving, setSaving] = useState(false);

  // Every opening starts from what it was opened with, not from last time.
  useEffect(() => {
    if (!visible) return;
    setKey(startKey);
    setDirection(entry?.direction || startDirection);
    setAmount(entry ? String(entry.amount) : '');
    setCurrency(entry?.currency || defaultCurrency);
    setDate(entry?.date ? new Date(entry.date) : new Date());
    setNote(entry?.description || '');
    setNoteOpen(!!entry?.description);
    setPicking(false);
    setSaving(false);
  }, [visible, startKey, startDirection, entry, defaultCurrency]);

  const jar = jars.find((j) => j.key === key) || jars[0];
  const last = jar ? lastAmount(entries, jar.key, direction, currency) : null;
  const quick = quickAmounts(currency, last);
  const value = parseFloat(cleanAmount(amount));
  const valid = !isNaN(value) && value > 0;
  const deposit = direction === 'deposit';

  async function save(close) {
    if (!valid || saving || !jar) return;
    setSaving(true);
    const payload = {
      type: jar.key === 'together' ? 'together' : 'personal',
      owner: jar.key === 'together' ? undefined : jar.userId,
      direction,
      amount: value,
      currency,
      description: note.trim(),
      date: date.toISOString(),
    };
    const shown = `${formatPlain(value)} ${currency}`;
    try {
      if (entry) {
        const res = await client.put(`/savings/${entry._id}`, payload);
        emit('savings', 'update', res.data.entry);
        toast.success(t('toast.savingsSaved'));
      } else {
        const res = await client.post('/savings', payload);
        const created = res.data.entry;
        emit('savings', 'create', created);
        toast.undo(t(deposit ? 'jar.deposited' : 'jar.withdrawn', { amount: shown, jar: jar.label }), async () => {
          try {
            await client.delete(`/savings/${created._id}`);
            emit('savings', 'delete', { _id: created._id });
          } catch (err) {
            if (err.queued) emit('savings', 'delete', { _id: created._id });
            else toast.error(t('toast.deleteFailed'));
          }
        });
      }
      close();
    } catch (err) {
      setSaving(false);
      // No answer means the offline queue has it and it will be sent.
      if (err.queued) {
        toast.success(t('toast.offline'));
        close();
        return;
      }
      toast.error(err.response?.data?.error || t('savings.saveError'), () => save(close));
    }
  }

  const today = localDateString(new Date()) === localDateString(date);
  const dateLabel = formatLongDate(localDateString(date), language);

  return (
    <Sheet visible={visible} onClose={onClose}>
      {(close) => (
        <View style={styles.body}>
          {jar && (
            <View style={styles.head}>
              <JarGlyph color={jar.color} share={jar.share} width={26} height={32} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.jarName} numberOfLines={1}>{jar.label}</Text>
                <Text style={styles.jarSub} numberOfLines={1}>
                  {`${t('jar.balance')} `}
                  <Plain value={jar.amount} style={styles.jarSub} />
                  {` ${currency}`}
                </Text>
              </View>
              {jars.length > 1 && !entry && (
                <Pressable onPress={() => setPicking((p) => !p)} style={styles.change} accessibilityRole="button">
                  <Text style={styles.changeText}>{t('jar.change')}</Text>
                </Pressable>
              )}
            </View>
          )}

          {picking && (
            <View style={styles.pickRow}>
              {jars.map((j) => {
                const on = j.key === key;
                return (
                  <Pressable
                    key={j.key}
                    onPress={() => {
                      setKey(j.key);
                      setPicking(false);
                    }}
                    style={[styles.pick, on && { borderColor: j.color, backgroundColor: tint(j.color, 0.14) }]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                  >
                    <Text style={[styles.pickText, on && { color: theme.text, fontFamily: font.bodySemiBold }]} numberOfLines={1}>{j.label}</Text>
                  </Pressable>
                );
              })}
            </View>
          )}

          <View style={styles.segment}>
            {['deposit', 'withdrawal'].map((d) => {
              const on = direction === d;
              return (
                <Pressable
                  key={d}
                  onPress={() => setDirection(d)}
                  style={[styles.segItem, on && { backgroundColor: gold }]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                >
                  <Text style={[styles.segText, on && styles.segTextOn]}>
                    {`${d === 'deposit' ? '+' : '−'}  ${t(d === 'deposit' ? 'jar.depositKind' : 'jar.withdrawKind')}`}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <AmountField
            plain
            label={t('jar.amount')}
            value={amount}
            onChangeText={setAmount}
            currency={currency}
            currencies={entry ? undefined : CURRENCIES}
            onPickCurrency={setCurrency}
            surface={theme.isDark ? theme.surface : '#F4F2EC'}
            focusDelay={350}
          />

          <View style={styles.quickRow}>
            {last != null && (
              <Pressable onPress={() => setAmount(String(last))} style={[styles.quick, { borderColor: gold, backgroundColor: tint(gold, 0.14) }]} accessibilityRole="button">
                <Text style={[styles.quickText, { color: gold, fontFamily: font.bodySemiBold }]} numberOfLines={1}>
                  {`${t('jar.likeLastTime')} · `}
                  <Plain value={last} style={[styles.quickText, { color: gold, fontFamily: font.bodySemiBold }]} />
                </Text>
              </Pressable>
            )}
            {quick.map((q) => (
              <Pressable key={q} onPress={() => setAmount(String(q))} style={styles.quick} accessibilityRole="button">
                <Text style={styles.quickText}>{formatPlain(q)}</Text>
              </Pressable>
            ))}
          </View>

          <View style={styles.metaRow}>
            <Pressable onPress={() => setDatePicking(true)} style={styles.meta} accessibilityRole="button">
              <Text style={styles.metaText}>{today ? t('home.today') : dateLabel}</Text>
            </Pressable>
            {!noteOpen && (
              <Pressable onPress={() => setNoteOpen(true)} style={styles.meta} accessibilityRole="button">
                <Text style={[styles.metaText, { color: theme.primary }]}>{t('jar.addNote')}</Text>
              </Pressable>
            )}
          </View>
          {noteOpen && (
            <TextInput
              value={note}
              onChangeText={setNote}
              placeholder={t('jar.notePlaceholder')}
              placeholderTextColor={theme.textSecondary}
              style={styles.note}
              returnKeyType="done"
            />
          )}
          {datePicking && (
            <DateTimePicker
              value={date}
              mode="date"
              display={Platform.OS === 'ios' ? 'spinner' : 'default'}
              maximumDate={new Date()}
              onChange={(event, picked) => {
                setDatePicking(false);
                if (event.type === 'set' && picked) setDate(picked);
              }}
            />
          )}

          <Pressable
            onPress={() => save(close)}
            disabled={!valid || saving}
            style={[styles.save, { backgroundColor: gold, opacity: valid && !saving ? 1 : 0.45 }]}
            accessibilityRole="button"
          >
            <Text style={styles.saveText}>
              {entry
                ? t('jar.saveChanges')
                : valid
                  ? t(deposit ? 'jar.depositAmount' : 'jar.withdrawAmount', { amount: formatPlain(value) })
                  : t(deposit ? 'jar.deposit' : 'jar.withdraw')}
            </Text>
          </Pressable>
        </View>
      )}
    </Sheet>
  );
}

function createStyles(theme) {
  const ground = theme.isDark ? theme.background : '#FFFFFF';
  return StyleSheet.create({
    body: { paddingHorizontal: space.md, gap: space.sm + 4 },
    head: { flexDirection: 'row', alignItems: 'center', gap: space.sm + 2 },
    jarName: { fontFamily: font.display, fontSize: 17, lineHeight: 22, color: theme.text },
    jarSub: { ...type.secondary, fontSize: 12, color: theme.textSecondary, ...tabular },
    change: { minHeight: HIT, justifyContent: 'center', paddingHorizontal: space.xs },
    changeText: { fontFamily: font.bodySemiBold, fontSize: 13, color: theme.primary },
    pickRow: { flexDirection: 'row', gap: space.xs + 2 },
    pick: {
      flex: 1,
      height: 40,
      borderRadius: radius.pill,
      borderWidth: 1.5,
      borderColor: theme.border,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: space.sm,
    },
    pickText: { ...type.secondary, color: theme.textSecondary },
    segment: { flexDirection: 'row', padding: 3, borderRadius: radius.control + 4, backgroundColor: ground, borderWidth: 1, borderColor: theme.border },
    segItem: { flex: 1, height: 40, borderRadius: radius.control + 1, alignItems: 'center', justifyContent: 'center' },
    segText: { fontFamily: font.body, fontSize: 14, color: theme.textSecondary },
    segTextOn: { fontFamily: font.bodySemiBold, color: '#14201C' },
    quickRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs + 2, justifyContent: 'center' },
    quick: {
      height: 40,
      paddingHorizontal: space.sm + 4,
      borderRadius: radius.pill,
      borderWidth: 1.5,
      borderColor: theme.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    quickText: { fontFamily: font.body, fontSize: 13, color: theme.text, ...tabular },
    metaRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
    meta: { minHeight: 40, justifyContent: 'center' },
    metaText: { ...type.secondary, color: theme.textSecondary },
    note: {
      ...type.body,
      color: theme.text,
      backgroundColor: ground,
      borderRadius: radius.control,
      borderWidth: 1,
      borderColor: theme.border,
      paddingHorizontal: space.sm + 4,
      height: HIT,
    },
    save: { height: 52, borderRadius: radius.card, alignItems: 'center', justifyContent: 'center', marginTop: space.xs },
    saveText: { fontFamily: font.display, fontSize: 16, color: '#14201C' },
  });
}
