import React, { useMemo, useCallback, useRef, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, Alert, Animated, Platform } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import DateTimePicker from '@react-native-community/datetimepicker';
import client from '../api/client';
import { cachedGet } from '../api/cachedGet';
import { peekHistory } from '../api/history';
import { dayOf } from '../utils/money';
import { useSettings } from '../context/SettingsContext';
import { useTheme } from '../context/ThemeContext';
import { useHouseholds } from '../context/HouseholdContext';
import Screen from '../components/Screen';
import StatsSkeleton from '../components/StatsSkeleton';
import LoadFailed from '../components/LoadFailed';
import StaleNotice from '../components/StaleNotice';
import { useDeferredSkeleton } from '../components/Skeleton';
import { useToast } from '../components/Toast';
import { useDataEvents } from '../context/DataEventsContext';
import { useOnDataEvent, applyDataEvent } from '../context/DataEventsContext';
import CategoryBars from '../components/stats/CategoryBars';
import Money from '../components/AmountText';
import { usePersonColor } from '../context/PersonColorsContext';
import { useCategories } from '../context/CategoriesContext';
import { categoryColor } from '../utils/categoryColor';
import { formatLongDate } from '../i18n/dateFormat';
import { space, radius, type, font, HIT } from '../theme/scale';

const CURRENCY_ORDER = ['RSD', 'EUR', 'USD'];

function rank(currency) {
  const i = CURRENCY_ORDER.indexOf(currency);
  return i === -1 ? CURRENCY_ORDER.length : i;
}

// In the order they were entered. Ids are issued in time order, so they sort
// the same way whichever list the day came from.
function byEntryOrder(list) {
  return [...list].sort((a, b) => String(a._id).localeCompare(String(b._id)));
}

// The day out of the expense history Money and Analysis keep in memory, so a
// bar tapped in Analysis opens its day at once. Null when the history is not
// in memory or does not reach that far; the screen then waits for its read.
function seedDay(date) {
  if (Number(date.slice(0, 4)) > new Date().getFullYear()) return null;
  const all = peekHistory('expenses');
  return all ? byEntryOrder(all.filter((e) => dayOf(e) === date)) : null;
}

// Where one day's money went.
//
// Drawn as the month's Analysis is drawn, because it is the same question at
// a smaller width: one figure, then the ranked list, then the entries. It used
// to open on three equal boxes — total, personal, together — which put three
// figures of the same size side by side and left the eye to decide which one
// the screen was about. The total is the figure; personal and together are a
// switch under it that narrows everything below, and each half still shows
// what it holds, so the switch is also the split.
export default function ExpenseStatsScreen({ route, navigation }) {
  const personColor = usePersonColor();
  const { expenseCategories } = useCategories();
  const { isSolo } = useHouseholds();
  const { date } = route.params;
  const { t, language } = useSettings();
  const { theme } = useTheme();
  const toast = useToast();
  const { emit } = useDataEvents();
  const styles = useMemo(() => createStyles(theme), [theme]);
  // The day's expenses, carrying the day they belong to. Picking another day
  // from the date row used to leave the previous day's list and totals on
  // screen under the new date until the request came back.
  const [data, setData] = useState(() => ({ date, expenses: seedDay(date) }));
  const [outcome, setOutcome] = useState(null);
  const seeded = useMemo(() => seedDay(date), [date]);
  const expenses = data.date === date ? data.expenses : seeded;
  const loadFailed = outcome?.date === date && outcome.failed;
  const staleAt = outcome?.date === date ? outcome.staleAt : null;
  const [showDatePicker, setShowDatePicker] = useState(false);
  // typeFilter: 'all' | 'personal' | 'together'; personFilter: 'all' | owner name.
  // personFilter can arrive preselected from the Analysis person chips.
  const [typeFilter, setTypeFilter] = useState('all');
  const [personFilter, setPersonFilter] = useState(route.params.person || 'all');
  const fade = useRef(new Animated.Value(1)).current;

  const load = useCallback(async () => {
    try {
      const res = await cachedGet(`/stats/${date}`);
      // An answer for a day that is no longer on screen is simply kept under
      // its own date, where nothing reads it.
      setData({ date, expenses: byEntryOrder(res.data.expenses || []) });
      setOutcome({ date, failed: false, staleAt: res.stale ? res.at || null : null });
    } catch (err) {
      console.log('Failed to load expense stats:', err.message);
      setOutcome({ date, failed: true, staleAt: null });
    }
  }, [date]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  // Only records belonging to the day being shown.
  useOnDataEvent((event) => {
    if (event.kind !== 'expense') return;
    setData((prev) => {
      const base = prev.date === date ? prev.expenses : seedDay(date);
      return {
        date,
        expenses: applyDataEvent(base || [], event, { belongs: (r) => String(r.date).slice(0, 10) === date }),
      };
    });
  });

  function animateContent() {
    fade.setValue(0);
    Animated.timing(fade, { toValue: 1, duration: 150, useNativeDriver: true }).start();
  }

  function changeTypeFilter(next) {
    if (next === typeFilter) return;
    setTypeFilter(next);
    animateContent();
  }

  function changePersonFilter(next) {
    if (next === personFilter) return;
    setPersonFilter(next);
    animateContent();
  }

  function handleDelete(id) {
    Alert.alert(t('expenseStats.deleteTitle'), t('expenseStats.deleteConfirm'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: async () => {
          try {
            await client.delete(`/expenses/${id}`);
            emit('expense', 'delete', { _id: id });
            toast.success(t('toast.expenseDeleted'));
          } catch (err) {
            // No response means the offline queue took it and it WILL be
            // sent; the row goes now, the same as it would have.
            if (err.queued) {
              emit('expense', 'delete', { _id: id });
              toast.success(t('toast.offline'));
            } else {
              toast.error(t('toast.saveFailed'));
            }
          }
          load();
        },
      },
    ]);
  }

  const showSkeleton = useDeferredSkeleton(expenses === null && !loadFailed);
  const title = t('nav.expenses');

  if (expenses === null) {
    return (
      <Screen title={title} showPrivacyToggle>
        {loadFailed ? <LoadFailed onRetry={load} /> : showSkeleton ? <StatsSkeleton /> : <View />}
      </Screen>
    );
  }

  const persons = [...new Set(expenses.map((e) => e.owner?.name).filter(Boolean))].sort();
  // A household of one never sees personal against together, so the filter
  // cannot be left on a half it has no way to see or switch off.
  const activeType = isSolo ? 'all' : typeFilter;
  const personExpenses = personFilter === 'all' ? expenses : expenses.filter((e) => e.owner?.name === personFilter);
  const filteredExpenses = activeType === 'all' ? personExpenses : personExpenses.filter((e) => e.type === activeType);

  const grouped = {};
  for (const e of personExpenses) {
    if (!grouped[e.currency]) grouped[e.currency] = [];
    grouped[e.currency].push(e);
  }
  const currencies = Object.keys(grouped).sort((a, b) => rank(a) - rank(b));

  const typeLabel = {
    all: t('expenseStats.total'),
    personal: t('expenseStats.personal'),
    together: t('expenseStats.together'),
  };

  return (
    <Screen title={title} showPrivacyToggle>
      <StaleNotice at={staleAt} />
      <ScrollView style={styles.container} contentContainerStyle={styles.content}>
        {/* Which day this is, as a row that looks like it opens something —
            because it does. It was a small pill that did not. */}
        <Pressable
          style={({ pressed }) => [styles.dateRow, pressed && styles.pressed]}
          onPress={() => setShowDatePicker(true)}
          accessibilityRole="button"
          accessibilityLabel={t('dayDetail.chooseDay')}
        >
          <Ionicons name="calendar-outline" size={18} color={theme.primary} />
          <Text style={styles.dateText}>{formatLongDate(date, language)}</Text>
          <Ionicons name="chevron-down" size={18} color={theme.textSecondary} />
        </Pressable>
        {showDatePicker && (
          <DateTimePicker
            value={new Date(date + 'T00:00:00')}
            mode="date"
            display={Platform.OS === 'ios' ? 'spinner' : 'default'}
            onChange={(event, selected) => {
              setShowDatePicker(false);
              if (selected) {
                const y = selected.getFullYear();
                const m = String(selected.getMonth() + 1).padStart(2, '0');
                const d = String(selected.getDate()).padStart(2, '0');
                navigation.setParams({ date: `${y}-${m}-${d}` });
              }
            }}
          />
        )}

        {/* A filter offering "everyone" and one name is taps that change
            nothing, so the chips need two people in the day to appear. */}
        {persons.length > 1 && (
          <View style={styles.chipRow}>
            {['all', ...persons].map((name) => {
              const active = personFilter === name;
              const color = name === 'all' ? theme.primary : personColor(name);
              return (
                <Pressable
                  key={name}
                  onPress={() => changePersonFilter(name)}
                  style={[styles.chip, active && { backgroundColor: color, borderColor: color }]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                >
                  {name !== 'all' && !active && <View style={[styles.chipDot, { backgroundColor: color }]} />}
                  <Text style={[styles.chipText, active && styles.chipTextActive]} numberOfLines={1}>
                    {name === 'all' ? t('stats.everyone') : name}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        )}

        {currencies.length === 0 && (
          <View style={styles.quietCard}>
            <Text style={styles.emptyText}>{t('expenseStats.noneYet')}</Text>
          </View>
        )}

        {currencies.map((currency, ci) => {
          const list = grouped[currency];
          const totals = { all: 0, personal: 0, together: 0 };
          for (const e of list) {
            totals.all += e.amount;
            if (e.type === 'personal') totals.personal += e.amount;
            else totals.together += e.amount;
          }

          const typeFiltered = activeType === 'all' ? list : list.filter((e) => e.type === activeType);
          const filteredTotal = typeFiltered.reduce((sum, e) => sum + e.amount, 0);

          const byCategory = {};
          const byOwner = {};
          for (const e of typeFiltered) {
            byCategory[e.category] = (byCategory[e.category] || 0) + e.amount;
            const ownerName = e.owner?.name || '?';
            if (!byOwner[ownerName]) byOwner[ownerName] = { total: 0, personal: 0, together: 0 };
            byOwner[ownerName].total += e.amount;
            byOwner[ownerName][e.type] += e.amount;
          }
          const owners = Object.entries(byOwner).sort((a, b) => a[0].localeCompare(b[0]));

          // The same ranked list the month uses, for the same reason: the ring
          // was decoration above a legend that was already doing the work.
          const categories = Object.entries(byCategory)
            .sort((a, b) => b[1] - a[1])
            .map(([name, amount]) => ({ name, amount, color: categoryColor(name, expenseCategories) }));

          return (
            <View key={currency} style={ci > 0 && styles.nextCurrency}>
              <Text style={styles.label}>
                {currencies.length > 1 ? `${typeLabel[activeType]} · ${currency}` : typeLabel[activeType]}
              </Text>
              <Animated.View style={{ opacity: fade }}>
                <Money value={filteredTotal} currency={currency} style={ci === 0 ? styles.figure : styles.figureSecondary} />
              </Animated.View>

              {!isSolo && (
                <View style={styles.segment}>
                  {['all', 'personal', 'together'].map((key) => {
                    const active = activeType === key;
                    return (
                      <Pressable
                        key={key}
                        onPress={() => changeTypeFilter(key)}
                        style={[styles.segmentItem, active && styles.segmentItemActive]}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                      >
                        <Text style={[styles.segmentLabel, active && styles.segmentTextActive]}>{typeLabel[key]}</Text>
                        <Money
                          value={totals[key]}
                          currency={currency}
                          style={[styles.segmentAmount, active && styles.segmentTextActive]}
                          numberOfLines={1}
                        />
                      </Pressable>
                    );
                  })}
                </View>
              )}

              <Animated.View style={{ opacity: fade }}>
                <Text style={[styles.label, styles.sectionGap]}>{t('stats.whereItWent')}</Text>
                <CategoryBars
                  data={categories}
                  total={filteredTotal}
                  currency={currency}
                  emptyLabel={t('expenseStats.noneYet')}
                />

                {personFilter === 'all' && owners.length > 1 && (
                  <>
                    <Text style={[styles.label, styles.sectionGap]}>{t('expenseStats.byPerson')}</Text>
                    <View style={styles.listCard}>
                      {owners.map(([name, b], i) => (
                        <View
                          key={name}
                          style={[styles.row, { borderLeftColor: personColor(name) }, i > 0 && styles.rowDivided]}
                        >
                          <View style={{ flex: 1 }}>
                            <Text style={styles.rowTitle}>{name}</Text>
                            {activeType === 'all' && (
                              <View style={styles.subRow}>
                                <Text style={styles.rowMeta}>{t('expenseStats.personal')}</Text>
                                <Money value={b.personal} currency={currency} style={styles.subAmount} />
                                <View style={styles.subDot} />
                                <Text style={styles.rowMeta}>{t('expenseStats.together')}</Text>
                                <Money value={b.together} currency={currency} style={styles.subAmount} />
                              </View>
                            )}
                          </View>
                          <Money value={b.total} currency={currency} style={styles.rowAmount} />
                        </View>
                      ))}
                    </View>
                  </>
                )}
              </Animated.View>
            </View>
          );
        })}

        {expenses.length > 0 && (
          <Animated.View style={{ opacity: fade }}>
            <Text style={[styles.label, styles.sectionGap]}>
              {t('expenseStats.allExpenses')}
              {activeType !== 'all' ? ` · ${typeLabel[activeType]}` : ''}
              {personFilter !== 'all' ? ` · ${personFilter}` : ''}
            </Text>
            {filteredExpenses.length === 0 ? (
              <View style={styles.quietCard}>
                <Text style={styles.emptyText}>{t('expenseStats.noneYet')}</Text>
              </View>
            ) : (
              <View style={styles.listCard}>
                {filteredExpenses.map((e, i) => {
                  const subtitle = [
                    !isSolo && (e.type === 'personal' ? t('expenseStats.personal') : t('expenseStats.together')),
                    !isSolo && e.owner?.name,
                    e.description,
                  ]
                    .filter(Boolean)
                    .join(' · ');
                  return (
                    <Pressable
                      key={e._id}
                      style={({ pressed }) => [
                        styles.row,
                        { borderLeftColor: personColor(e.owner?.name) },
                        i > 0 && styles.rowDivided,
                        pressed && styles.pressed,
                      ]}
                      onLongPress={() => handleDelete(e._id)}
                      onPress={() => navigation.navigate('ExpenseForm', { date, expense: e })}
                      accessibilityRole="button"
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={styles.rowTitle} numberOfLines={1}>{e.category}</Text>
                        {subtitle ? <Text style={styles.rowMeta} numberOfLines={2}>{subtitle}</Text> : null}
                      </View>
                      <Money value={e.amount} currency={e.currency} style={styles.rowAmount} />
                    </Pressable>
                  );
                })}
              </View>
            )}
            <Text style={styles.hint}>{t('expenseStats.hint')}</Text>
          </Animated.View>
        )}
      </ScrollView>
    </Screen>
  );
}

function createStyles(theme) {
  const edge = { borderWidth: theme.isDark ? 1 : 0, borderColor: theme.border };
  // Text on a filled accent. In the dark the accent is a light green, and
  // white on it is the one combination here that fails contrast.
  const onAccent = theme.isDark ? '#06201A' : '#FFFFFF';
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: theme.background },
    content: { padding: space.md, paddingBottom: space.xl },
    pressed: { opacity: 0.7 },

    dateRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.sm,
      minHeight: HIT,
      paddingHorizontal: space.sm + 4,
      marginBottom: space.md,
      borderRadius: radius.card,
      backgroundColor: theme.surface,
      ...edge,
    },
    dateText: { flex: 1, ...type.section, color: theme.text },

    chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs + 2, marginBottom: space.lg - 4 },
    chip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.xs + 2,
      height: HIT - 8,
      paddingHorizontal: space.md - 2,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: theme.border,
      backgroundColor: theme.surface,
      maxWidth: 170,
    },
    chipDot: { width: 8, height: 8, borderRadius: 4 },
    chipText: { ...type.secondary, color: theme.textSecondary },
    chipTextActive: { color: onAccent, fontFamily: font.bodySemiBold },

    label: { ...type.label, color: theme.textSecondary, marginBottom: space.sm },
    sectionGap: { marginTop: space.lg + 4 },
    nextCurrency: { marginTop: space.xl, paddingTop: space.lg, borderTopWidth: 1, borderTopColor: theme.border },
    figure: { ...type.amountLarge, color: theme.text },
    figureSecondary: { ...type.amountMedium, color: theme.text },

    segment: {
      flexDirection: 'row',
      marginTop: space.md,
      padding: 3,
      borderRadius: radius.control + 4,
      backgroundColor: theme.surface,
      ...edge,
    },
    segmentItem: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: 56,
      paddingHorizontal: space.xs,
      borderRadius: radius.control + 1,
    },
    segmentItemActive: { backgroundColor: theme.primary },
    segmentLabel: { ...type.secondary, fontSize: 12, color: theme.textSecondary },
    segmentAmount: { ...type.amountSmall, fontSize: 14, color: theme.text, marginTop: 1 },
    segmentTextActive: { color: onAccent },

    quietCard: {
      backgroundColor: theme.surface,
      borderRadius: radius.card,
      paddingVertical: space.lg,
      paddingHorizontal: space.md,
      ...edge,
    },
    emptyText: { ...type.secondary, color: theme.textSecondary, textAlign: 'center' },

    listCard: { backgroundColor: theme.surface, borderRadius: radius.card, overflow: 'hidden', ...edge },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.sm + 2,
      minHeight: HIT + 8,
      borderLeftWidth: 4,
      paddingVertical: space.sm + 2,
      paddingHorizontal: space.md - 4,
    },
    rowDivided: { borderTopWidth: 1, borderTopColor: theme.background },
    rowTitle: { ...type.bodyStrong, color: theme.text },
    rowMeta: { ...type.secondary, fontSize: 12, color: theme.textSecondary, marginTop: 1 },
    rowAmount: { ...type.amountSmall, color: theme.text },
    subRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: space.xs + 1, marginTop: 2 },
    subAmount: { ...type.amountSmall, fontSize: 12, color: theme.text },
    subDot: { width: 3, height: 3, borderRadius: 1.5, backgroundColor: theme.textSecondary, marginHorizontal: space.xs - 1 },

    hint: { ...type.secondary, fontSize: 12, color: theme.textSecondary, textAlign: 'center', marginTop: space.md },
  });
}
