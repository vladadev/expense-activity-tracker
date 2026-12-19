import React, { useMemo, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Dimensions, TouchableOpacity, Pressable, Animated } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import useHistory from '../api/useHistory';
import { useSettings } from '../context/SettingsContext';
import { useHouseholds } from '../context/HouseholdContext';
import { useTheme } from '../context/ThemeContext';
import Screen from '../components/Screen';
import StaleNotice from '../components/StaleNotice';
import LoadFailed from '../components/LoadFailed';
import DayBarChart from '../components/DayBarChart';
import CategoryBars from '../components/stats/CategoryBars';
import SplitBar from '../components/stats/SplitBar';
import PeriodHeadline from '../components/stats/PeriodHeadline';
import Money from '../components/AmountText';
import { SkeletonBlock, useDeferredSkeleton } from '../components/Skeleton';
import useContentFade from '../components/useContentFade';
import { formatMonthYear, monthNameAfterDay } from '../i18n/dateFormat';
import { usePersonColor } from '../context/PersonColorsContext';
import { useCategories } from '../context/CategoriesContext';
import { categoryColor } from '../utils/categoryColor';
import {
  localDateString,
  monthRange,
  yearRange,
  comparableRange,
  inRange,
  signedAmount,
  totalsByCurrency,
  summarizeExpenses,
} from '../utils/money';
import { space, radius, type, HIT } from '../theme/scale';
import { IS_DESIGN } from '../theme/variant';
import EmptyState, { COMPACT_ACTION } from '../components/EmptyState';
import AddButton from '../components/buttons/AddButton';
import { localDayKey } from '../utils/notificationFeed';

const CURRENCY_ORDER = ['RSD', 'EUR', 'USD'];
const KINDS = ['expenses', 'income', 'savings'];

// Shared empties: a fresh {} every render makes every memo below it miss.
const EMPTY_OBJECT = {};
const EMPTY_ARRAY = [];

const EMPTY_MESSAGE = {
  expenses: 'stats.emptyExpenses',
  income: 'stats.emptyIncome',
  savings: 'stats.emptySavings',
};

const MONTHS_SHORT = {
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  sr: ['Jan', 'Feb', 'Mar', 'Apr', 'Maj', 'Jun', 'Jul', 'Avg', 'Sep', 'Okt', 'Nov', 'Dec'],
};

function rank(currency) {
  const i = CURRENCY_ORDER.indexOf(currency);
  return i === -1 ? CURRENCY_ORDER.length : i;
}

function hexToRgba(hex, alpha) {
  const clean = hex.replace('#', '');
  const bigint = parseInt(clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean, 16);
  const r = (bigint >> 16) & 255;
  const g = (bigint >> 8) & 255;
  const b = bigint & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

// Every calendar day between two ISO dates, the empty ones included. The
// chart used to plot only days that HAD an entry, which made its x-axis look
// like time without being it.
function daysBetween(from, to) {
  const out = [];
  const d = new Date(`${from}T00:00:00`);
  const end = new Date(`${to}T00:00:00`);
  while (d <= end) {
    out.push(localDateString(d));
    d.setDate(d.getDate() + 1);
  }
  return out;
}

// One section per currency, each with the same summary shape whatever the
// data type, so the screen below is written once rather than three times.
function sectionsFor(dataType, list) {
  const grouped = {};
  for (const e of list) {
    if (!grouped[e.currency]) grouped[e.currency] = [];
    grouped[e.currency].push(e);
  }
  return Object.keys(grouped)
    .sort((a, b) => rank(a) - rank(b))
    .map((currency) => {
      const items = grouped[currency];
      if (dataType === 'expenses') return { currency, list: items, summary: summarizeExpenses(items) };

      const summary = { total: 0, personalTotal: 0, togetherTotal: 0, byCategory: {}, byOwner: {} };
      for (const e of items) {
        const v = signedAmount(dataType, e);
        summary.total += v;
        if (dataType === 'savings') {
          if (e.type === 'personal') summary.personalTotal += v;
          else summary.togetherTotal += v;
        }
        const name = e.owner?.name || '?';
        if (!summary.byOwner[name]) summary.byOwner[name] = { total: 0, personal: 0, together: 0 };
        summary.byOwner[name].total += v;
        if (dataType === 'savings') summary.byOwner[name][e.type === 'personal' ? 'personal' : 'together'] += v;
      }
      return { currency, list: items, summary };
    });
}

// `embedded` means this screen is a face of Money rather than a destination of
// its own: it draws its body, and the title, the eye and the gear belong to the
// screen above it. See MoneyScreen.
//
// Every figure here is worked out on the phone from three lists — expenses,
// income, savings — that Money has usually read already (see utils/money).
// So a tap on a period, a year, a data type or a person changes what is drawn
// in the same frame; nothing on this screen waits for the network except the
// very first read of a list nobody has read yet.
export default function StatsScreen({ navigation, embedded = false }) {
  const { isSolo } = useHouseholds();
  const personColor = usePersonColor();
  const { expenseCategories } = useCategories();
  const { t, language, formatAmount } = useSettings();
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [dataType, setDataType] = useState('expenses'); // 'expenses' | 'income' | 'savings'
  const [periodMode, setPeriodMode] = useState('month'); // 'month' | 'year'
  const [monthOffset, setMonthOffset] = useState(0);
  const [yearOffset, setYearOffset] = useState(0);
  // Which currency is shown in full. Null until the data says which one this
  // household actually spends in.
  const [currencyPick, setCurrencyPick] = useState(null);
  // typeFilter: 'all' | 'personal' | 'together'; personFilter: 'all' | owner name.
  const [typeFilter, setTypeFilter] = useState('all');
  const [personFilter, setPersonFilter] = useState('all');
  const [fade, pulse] = useContentFade();

  const { lists, failed, staleAt, reload } = useHistory(KINDS);
  // The whole list for this data type, or null if it has never been read.
  const source = lists[dataType];
  const loadFailed = !source && !!failed[dataType];

  const { from, to } = periodMode === 'month' ? monthRange(monthOffset) : yearRange(yearOffset);
  const back = comparableRange(periodMode, periodMode === 'month' ? monthOffset : yearOffset);

  // This period's records. Null only while the list itself is unknown, which
  // is the one state that earns a skeleton.
  const periodList = useMemo(() => (source ? inRange(source, from, to) : null), [source, from, to]);
  // The period before, for "12% less than last month". From the same list, so
  // it arrives with the figure instead of a beat after it.
  const prevTotals = useMemo(
    () => (source ? totalsByCurrency(dataType, inRange(source, back.from, back.to)) : EMPTY_OBJECT),
    [source, dataType, back.from, back.to]
  );

  function changeTypeFilter(next) {
    const value = typeFilter === next ? 'all' : next;
    if (value === typeFilter) return;
    setTypeFilter(value);
    pulse();
  }

  function changePersonFilter(next) {
    if (next === personFilter) return;
    setPersonFilter(next);
    pulse();
  }

  const list = periodList || EMPTY_ARRAY;
  const chipPersons = useMemo(() => [...new Set(list.map((e) => e.owner?.name).filter(Boolean))].sort(), [list]);
  const personList = useMemo(
    () => (personFilter === 'all' ? list : list.filter((e) => e.owner?.name === personFilter)),
    [list, personFilter]
  );
  const sections = useMemo(() => sectionsFor(dataType, personList), [dataType, personList]);

  const now = new Date();
  const shownYear = now.getFullYear() + yearOffset;
  const shownMonth = new Date(now.getFullYear(), now.getMonth() + monthOffset, 1);
  const currentOffset = periodMode === 'month' ? monthOffset : yearOffset;
  const setCurrentOffset = periodMode === 'month' ? setMonthOffset : setYearOffset;
  const heading =
    periodMode === 'month' ? formatMonthYear(shownMonth, language) : language === 'sr' ? `${shownYear}.` : `${shownYear}`;

  const typeFilterLabel =
    typeFilter === 'personal'
      ? t('expenseStats.personal')
      : typeFilter === 'together'
        ? t('expenseStats.together')
        : t('expenseStats.total');

  // Who it was, within one day. Sorted by name so the colours stack in the
  // same order every day and the eye can follow one band across the month.
  function segmentsOf(by) {
    return Object.entries(by)
      // Not `v > 0`: a savings withdrawal is negative, and dropping it here
      // left the chart with nothing to draw on the days money left.
      .filter(([, v]) => v !== 0)
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([name, value]) => ({ key: name, value, color: personColor(name) }));
  }

  // One bar per day of the period, or per month of the year — every one of
  // them, including the days nothing happened on.
  function barsFor(items) {
    const add = (slot, e) => {
      const v = signedAmount(dataType, e);
      slot.value += v;
      const name = e.owner?.name || '?';
      slot.by[name] = (slot.by[name] || 0) + v;
    };

    if (periodMode === 'year') {
      const months = Array.from({ length: 12 }, () => ({ value: 0, by: {} }));
      for (const e of items) {
        if (typeFilter !== 'all' && e.type !== typeFilter) continue;
        add(months[parseInt(e.date.slice(5, 7), 10) - 1], e);
      }
      const labels = MONTHS_SHORT[language] || MONTHS_SHORT.en;
      return months.map((m, i) => ({ label: labels[i], date: i, value: m.value, segments: segmentsOf(m.by) }));
    }

    const all = daysBetween(from, to);
    const bucket = {};
    for (const d of all) bucket[d] = { value: 0, by: {} };
    for (const e of items) {
      if (typeFilter !== 'all' && e.type !== typeFilter) continue;
      const slot = bucket[e.date.slice(0, 10)];
      if (slot) add(slot, e);
    }
    return all.map((d) => ({
      label: String(parseInt(d.slice(8, 10), 10)),
      date: d,
      value: bucket[d].value,
      segments: segmentsOf(bucket[d].by),
    }));
  }

  // The currency this household actually spends in leads; the rest wait behind
  // a pill. Repeating the whole screen once per currency was what made it
  // three screens long instead of one.
  const biggest = sections.reduce((best, s) => (!best || s.summary.total > best.summary.total ? s : best), null);
  const active = sections.find((x) => x.currency === currencyPick) || biggest;
  const hasData = personList.length > 0;

  function handleBarPress(date) {
    if (periodMode === 'month') {
      // A per-day detail screen only exists for expenses.
      if (dataType !== 'expenses') return;
      navigation.navigate('ExpenseStats', { date, person: personFilter !== 'all' ? personFilter : undefined });
      return;
    }
    // Year view: a bar is a month — drill into that month's view.
    const target = new Date(shownYear, date, 1);
    const offset = (target.getFullYear() - now.getFullYear()) * 12 + (target.getMonth() - now.getMonth());
    if (offset > 0) return;
    setMonthOffset(offset);
    setPeriodMode('month');
    pulse();
  }

  // There is nothing to draw for this data type yet. The deferred skeleton
  // holds off for 200ms first, so a list that arrives quickly never flashes
  // placeholders on its way to the figures.
  const showSkeleton = useDeferredSkeleton(!periodList && !loadFailed);

  // Says up to when, while the period is still running: "manje nego od 1. do
  // 10. novembra" rather than "than last month", which it is not.
  const backEnd = new Date(`${back.to}T00:00:00`);
  const prevLabel = back.partial
    ? t(periodMode === 'month' ? 'stats.vsPrevMonthSoFar' : 'stats.vsPrevYearSoFar', {
        day: backEnd.getDate(),
        month: monthNameAfterDay(backEnd.getMonth(), language),
      })
    : t(periodMode === 'month' ? 'stats.vsPrevMonth' : 'stats.vsPrevYear');
  const chartWidth = Dimensions.get('window').width - 64;

  let headlineTotal = 0;
  let categories = [];
  let splitParts = [];
  let bars = [];
  let owners = [];

  if (active) {
    const { summary, list: activeList } = active;

    headlineTotal =
      typeFilter === 'personal'
        ? summary.personalTotal
        : typeFilter === 'together'
          ? summary.togetherTotal
          : summary.total;

    if (dataType === 'expenses') {
      const byCategory =
        typeFilter === 'personal'
          ? summary.byCategoryPersonal
          : typeFilter === 'together'
            ? summary.byCategoryTogether
            : summary.byCategory;
      categories = Object.entries(byCategory)
        .sort((x, y) => y[1] - x[1])
        .map(([name, amount]) => ({ name, amount, color: categoryColor(name, expenseCategories) }));
    }

    if (!isSolo && dataType !== 'income' && summary.personalTotal + summary.togetherTotal > 0) {
      splitParts = [
        { key: 'personal', name: t('expenseStats.personal'), amount: summary.personalTotal, color: theme.primary },
        { key: 'together', name: t('expenseStats.together'), amount: summary.togetherTotal, color: '#F59E0B' },
      ];
    }

    bars = barsFor(activeList);
    owners = Object.entries(summary.byOwner || {});
  }

  const hasBars = bars.some((d) => d.value !== 0);
  const legend = chipPersons.map((name) => ({ key: name, name, color: personColor(name) }));

  return (
    <Screen title={t('nav.stats')} showBack={false} showPrivacyToggle bare={embedded}>
      <StaleNotice at={staleAt} />
      <ScrollView contentContainerStyle={{ padding: space.md }}>
        {/* The controls are drawn whatever the data is doing. They used to
            vanish with the rest of the screen while a period loaded, so the
            tap that asked for it seemed to have emptied the page. */}
        <View style={styles.segmentRow}>
          {[
            { key: 'expenses', label: t('finance.expenses') },
            { key: 'income', label: t('finance.incomeSection') },
            { key: 'savings', label: t('finance.savings') },
          ].map((seg) => (
            <TouchableOpacity
              key={seg.key}
              style={[styles.segment, dataType === seg.key && { backgroundColor: theme.primary }]}
              onPress={() => {
                if (dataType !== seg.key) {
                  setDataType(seg.key);
                  // Every choice here belongs to the data it was made in. A
                  // person who appears in the expenses may have no savings at
                  // all, and carrying their name across reads as an empty
                  // month rather than as a filter still being on; a currency
                  // picked on one card may not exist on the next.
                  setTypeFilter('all');
                  setPersonFilter('all');
                  setCurrencyPick(null);
                  pulse();
                }
              }}
              activeOpacity={0.7}
            >
              <Text style={[styles.segmentText, dataType === seg.key && styles.segmentTextActive]}>{seg.label}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <View style={styles.monthNavRow}>
          <TouchableOpacity
            onPress={() => {
              setCurrentOffset((o) => o - 1);
              pulse();
            }}
            style={styles.navButton}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Ionicons name="chevron-back" size={24} color={theme.primary} />
          </TouchableOpacity>
          <Text style={styles.monthHeading}>{heading}</Text>
          <TouchableOpacity
            onPress={() => {
              setCurrentOffset((o) => Math.min(o + 1, 0));
              pulse();
            }}
            disabled={currentOffset >= 0}
            style={styles.navButton}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Ionicons name="chevron-forward" size={24} color={currentOffset >= 0 ? theme.border : theme.primary} />
          </TouchableOpacity>
        </View>

        {/* Period length and currency are both "how wide am I looking", so they
            share a row rather than taking one each. */}
        <View style={styles.scopeRow}>
          {[
            { key: 'month', label: t('stats.monthly') },
            { key: 'year', label: t('stats.yearly') },
          ].map((seg) => {
            const on = periodMode === seg.key;
            return (
              <Pressable
                key={seg.key}
                style={[styles.scopePill, on && styles.scopePillOn]}
                onPress={() => {
                  if (periodMode !== seg.key) {
                    setPeriodMode(seg.key);
                    pulse();
                  }
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
              >
                <Text style={[styles.scopePillText, on && styles.scopePillTextOn]}>{seg.label}</Text>
              </Pressable>
            );
          })}

          {sections.length > 1 && <View style={styles.scopeGap} />}
          {sections.length > 1 &&
            sections.map((sec) => {
              const on = active && sec.currency === active.currency;
              return (
                <Pressable
                  key={sec.currency}
                  style={[styles.scopePill, on && styles.scopePillOn]}
                  onPress={() => {
                    setCurrencyPick(sec.currency);
                    pulse();
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                >
                  <Text style={[styles.scopePillText, on && styles.scopePillTextOn]}>{sec.currency}</Text>
                </Pressable>
              );
            })}
        </View>

        {/* More than one, not more than zero: a filter offering "everyone" and
            a single name is three taps that change nothing. */}
        {chipPersons.length > 1 && (
          <View style={styles.personRow}>
            <TouchableOpacity
              style={[
                styles.personChip,
                personFilter === 'all' && { borderColor: theme.primary, backgroundColor: hexToRgba(theme.primary, 0.12) },
              ]}
              onPress={() => changePersonFilter('all')}
              activeOpacity={0.7}
            >
              <Text style={[styles.personChipText, personFilter === 'all' && { color: theme.primary, fontWeight: '700' }]}>
                {t('stats.everyone')}
              </Text>
            </TouchableOpacity>
            {chipPersons.map((name) => {
              const color = personColor(name);
              const on = personFilter === name;
              return (
                <TouchableOpacity
                  key={name}
                  style={[styles.personChip, on && { borderColor: color, backgroundColor: hexToRgba(color, 0.12) }]}
                  onPress={() => changePersonFilter(name)}
                  activeOpacity={0.7}
                >
                  <View style={[styles.personChipDot, { backgroundColor: color }]} />
                  <Text style={[styles.personChipText, on && { color, fontWeight: '700' }]}>{name}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        )}

        {/* Mounted for as long as the screen is — see useContentFade. Every
            state of the body lives INSIDE it, never instead of it. */}
        <Animated.View style={{ opacity: fade }}>
          {!periodList ? (
            loadFailed ? (
              <LoadFailed onRetry={reload} />
            ) : showSkeleton ? (
              <View style={styles.skeleton}>
                <SkeletonBlock width="40%" height={12} y={0} />
                <SkeletonBlock width="70%" height={34} radius={10} y={20} style={{ marginTop: space.sm }} />
                <SkeletonBlock width="100%" height={180} radius={radius.card} y={120} style={{ marginTop: space.lg }} />
              </View>
            ) : null
          ) : !hasData ? (
            // The list has been read, so this period really is empty rather
            // than not read yet — and the message says which of the three.
            IS_DESIGN ? (
              <EmptyState
                size="compact"
                title={t(EMPTY_MESSAGE[dataType]).replace(/\.$/, '')}
                text={t('empty.statsSub')}
                action={
                  dataType === 'expenses' && navigation ? (
                    <AddButton
                      label={t('empty.addExpense')}
                      filled
                      style={COMPACT_ACTION}
                      onPress={() => navigation.navigate('ExpenseForm', { date: localDayKey(new Date()) })}
                    />
                  ) : null
                }
              />
            ) : (
              <Text style={styles.emptyText}>{t(EMPTY_MESSAGE[dataType])}</Text>
            )
          ) : active ? (
            <>
              {/* The answer first. Everything under this is the working. */}
              <PeriodHeadline
                label={typeFilter === 'all' ? heading : `${heading} · ${typeFilterLabel}`}
                total={headlineTotal}
                prevTotal={typeFilter === 'all' ? prevTotals[active.currency] : null}
                prevLabel={prevLabel}
                currency={active.currency}
              />

              {dataType === 'expenses' && categories.length > 0 && (
                <View style={styles.sectionWrap}>
                  <Text style={styles.sectionTitle}>{t('stats.whereItWent')}</Text>
                  <CategoryBars data={categories} total={headlineTotal} currency={active.currency} />
                </View>
              )}

              {hasBars && (
                <View style={styles.sectionWrap}>
                  {/* The period in the heading, because the numbers along the
                      bottom are days of it and nothing else said so. */}
                  <Text style={styles.sectionTitle}>
                    {periodMode === 'month' ? t('stats.byDay') : t('stats.byMonth')} · {heading}
                  </Text>
                  <View style={styles.chartCard}>
                    <DayBarChart
                      data={bars}
                      width={chartWidth}
                      theme={theme}
                      formatAmount={formatAmount}
                      currency={active.currency}
                      onBarPress={dataType === 'expenses' ? handleBarPress : undefined}
                      legend={personFilter === 'all' ? legend : null}
                      caption={dataType === 'expenses' ? t('stats.tapForDetail') : null}
                    />
                  </View>
                </View>
              )}

              {splitParts.length === 2 && (
                <View style={styles.sectionWrap}>
                  <Text style={styles.sectionTitle}>{t('stats.personalVsTogether')}</Text>
                  <SplitBar
                    parts={splitParts}
                    active={typeFilter === 'all' ? null : typeFilter}
                    onPick={changeTypeFilter}
                    currency={active.currency}
                  />
                </View>
              )}

              {personFilter === 'all' && owners.length > 1 && (
                <View style={styles.sectionWrap}>
                  <Text style={styles.sectionTitle}>{t('stats.byPerson')}</Text>
                  {owners.map(([name, breakdown]) => {
                    const color = personColor(name);
                    return (
                      <View key={name} style={[styles.ownerCard, { borderLeftColor: color }]}>
                        <View style={styles.ownerHeader}>
                          <View style={[styles.ownerDot, { backgroundColor: color }]} />
                          <Text style={styles.ownerName}>{name}</Text>
                          <Money value={breakdown.total} currency={active.currency} style={styles.ownerTotal} />
                        </View>
                        {!isSolo && dataType !== 'income' && typeFilter === 'all' && (
                          <View style={styles.ownerBreakdownRow}>
                            <View style={styles.ownerBreakdownCol}>
                              <Text style={styles.ownerBreakdownLabel}>{t('expenseStats.personal')}</Text>
                              <Money value={breakdown.personal} currency={active.currency} style={styles.ownerBreakdownValue} />
                            </View>
                            <View style={styles.ownerBreakdownDivider} />
                            <View style={styles.ownerBreakdownCol}>
                              <Text style={styles.ownerBreakdownLabel}>{t('stats.toTogether')}</Text>
                              <Money value={breakdown.together} currency={active.currency} style={styles.ownerBreakdownValue} />
                            </View>
                          </View>
                        )}
                      </View>
                    );
                  })}
                </View>
              )}
            </>
          ) : null}
        </Animated.View>
      </ScrollView>
    </Screen>
  );
}

function createStyles(theme) {
  return StyleSheet.create({
    segmentRow: {
      flexDirection: 'row',
      backgroundColor: theme.surface,
      borderRadius: radius.control + 4,
      padding: 4,
      marginBottom: space.sm + 4,
      borderWidth: theme.isDark ? 1 : 0,
      borderColor: theme.border,
    },
    segment: { flex: 1, height: 42, justifyContent: 'center', borderRadius: radius.control, alignItems: 'center' },
    segmentText: { ...type.bodyStrong, fontSize: 14, color: theme.textSecondary },
    segmentTextActive: { color: '#fff' },

    monthNavRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    navButton: { width: HIT, height: HIT, alignItems: 'center', justifyContent: 'center' },
    monthHeading: { ...type.title, fontSize: 19, color: theme.text },

    // How wide am I looking: period length and currency, one row between them.
    scopeRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm - 2, marginBottom: space.md },
    scopeGap: { flex: 1 },
    scopePill: {
      minHeight: HIT - 10,
      justifyContent: 'center',
      paddingHorizontal: space.sm + 4,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: theme.border,
      backgroundColor: theme.surface,
    },
    scopePillOn: { borderColor: theme.primary, backgroundColor: hexToRgba(theme.primary, 0.12) },
    scopePillText: { ...type.secondary, color: theme.textSecondary },
    scopePillTextOn: { color: theme.primary, fontWeight: '700' },

    personRow: { flexDirection: 'row', gap: space.sm, marginBottom: space.md },
    personChip: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: space.sm - 2,
      minHeight: HIT - 10,
      borderRadius: radius.pill,
      borderWidth: 1.5,
      borderColor: theme.border,
      backgroundColor: theme.surface,
    },
    personChipDot: { width: 8, height: 8, borderRadius: 4 },
    personChipText: { ...type.secondary, color: theme.textSecondary },

    skeleton: { paddingTop: space.sm },

    // A rule and a label, not a card: these are headings over the working, and
    // boxing each one turned the page into a stack of slabs.
    sectionWrap: { marginTop: space.lg, paddingTop: space.md, borderTopWidth: 1, borderTopColor: theme.border },
    sectionTitle: { ...type.label, color: theme.textSecondary, marginBottom: space.sm + 4 },

    chartCard: {
      backgroundColor: theme.surface,
      borderRadius: radius.card,
      padding: space.md,
      borderWidth: theme.isDark ? 1 : 0,
      borderColor: theme.border,
    },

    ownerCard: {
      backgroundColor: theme.surface,
      borderRadius: radius.control,
      borderLeftWidth: 4,
      padding: space.sm + 4,
      marginBottom: space.sm + 2,
      borderTopWidth: theme.isDark ? 1 : 0,
      borderRightWidth: theme.isDark ? 1 : 0,
      borderBottomWidth: theme.isDark ? 1 : 0,
      borderColor: theme.border,
    },
    ownerHeader: { flexDirection: 'row', alignItems: 'center' },
    ownerDot: { width: 10, height: 10, borderRadius: 5, marginRight: space.sm },
    ownerName: { flex: 1, ...type.bodyStrong, color: theme.text },
    ownerTotal: { ...type.amountSmall, color: theme.text },
    ownerBreakdownRow: {
      flexDirection: 'row',
      marginTop: space.sm + 2,
      paddingTop: space.sm + 2,
      borderTopWidth: 1,
      borderTopColor: theme.border,
    },
    ownerBreakdownCol: { flex: 1, alignItems: 'center' },
    ownerBreakdownDivider: { width: 1, backgroundColor: theme.border, marginHorizontal: space.sm },
    ownerBreakdownLabel: { ...type.secondary, fontSize: 12, color: theme.textSecondary },
    ownerBreakdownValue: { ...type.amountSmall, fontSize: 14, color: theme.text, marginTop: 2 },

    emptyText: { ...type.secondary, color: theme.textSecondary, textAlign: 'center', marginTop: space.lg },
  });
}
