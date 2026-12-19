import React, { useMemo, useCallback, useState } from 'react';
import { View, Text, StyleSheet, Pressable, ScrollView, RefreshControl } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { cachedGet } from '../api/cachedGet';
import { useSettings } from '../context/SettingsContext';
import { useHouseholds } from '../context/HouseholdContext';
import { useTheme } from '../context/ThemeContext';
import { formatLongDate, formatTime } from '../i18n/dateFormat';
import Screen from '../components/Screen';
import LoadFailed from '../components/LoadFailed';
import EmptyState from '../components/EmptyState';
import { IS_DESIGN } from '../theme/variant';
import StaleNotice from '../components/StaleNotice';
import { SkeletonBlock, useDeferredSkeleton } from '../components/Skeleton';
import PersonTag from '../components/PersonTag';
import Money from '../components/AmountText';
import { usePersonColor } from '../context/PersonColorsContext';
import { space, radius, type, font, tabular, HIT } from '../theme/scale';

// The currency the household spends in leads, the rest follow — the same rule
// Analysis uses, so a day and its month do not disagree about which figure
// matters.
const CURRENCY_ORDER = ['RSD', 'EUR', 'USD'];

function hexToRgba(hex, alpha) {
  const clean = hex.replace('#', '');
  const bigint = parseInt(clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean, 16);
  const r = (bigint >> 16) & 255;
  const g = (bigint >> 8) & 255;
  const b = bigint & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

// One day, opened from the calendar.
//
// It answers two questions, in the order they are asked: what went out, and
// what is on. The money is one figure, the same shape Home and Money wear,
// because those three screens are the same question at three widths — a month,
// a balance, a day. The plans are one card with the entries in it, the same
// way the transactions list draws a day: a day is one thing with entries in
// it, not a column of separately floating slabs.
//
// The two things you do here — add an expense, add a plan — sit in a bar that
// does not scroll, for the reason the forms' save button does not: a day with
// eight plans used to put the add button below all eight.
export default function DayDetailScreen({ route, navigation }) {
  const { isSolo } = useHouseholds();
  const personColor = usePersonColor();
  const { date } = route.params;
  const { t, language } = useSettings();
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [byCurrency, setByCurrency] = useState({});
  const [events, setEvents] = useState([]);
  const [refreshing, setRefreshing] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [staleAt, setStaleAt] = useState(null);

  const load = useCallback(async () => {
    try {
      const [statsRes, eventsRes] = await Promise.all([
        cachedGet(`/stats/${date}`),
        cachedGet('/events', { params: { date } }),
      ]);
      setByCurrency(statsRes.data.byCurrency || {});
      setEvents(eventsRes.data.events || []);
      setStaleAt((statsRes.stale && statsRes.at) || (eventsRes.stale && eventsRes.at) || null);
      setLoaded(true);
      setLoadFailed(false);
    } catch (err) {
      console.log('Failed to load day detail:', err.message);
      setLoadFailed(true);
    }
  }, [date]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  async function onRefresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  const showSkeleton = useDeferredSkeleton(!loaded && !loadFailed);

  const currencies = Object.keys(byCurrency).sort(
    (a, b) => rank(a) - rank(b)
  );
  // All-day entries first in the order they were arranged, then the clock.
  const sortedEvents = [...events].sort((a, b) => {
    if (!a.startTime && !b.startTime) return (a.order ?? 0) - (b.order ?? 0);
    if (!a.startTime) return -1;
    if (!b.startTime) return 1;
    return a.startTime.localeCompare(b.startTime);
  });

  function renderBody() {
    // Failure before empty. "Nothing planned" for a day the phone simply could
    // not read is the one answer here that would be a lie.
    if (!loaded && loadFailed) return <LoadFailed onRetry={load} />;
    if (!loaded) {
      return showSkeleton ? (
        <View>
          <SkeletonBlock width={90} height={12} radius={4} y={10} />
          <SkeletonBlock width={180} height={40} radius={8} y={30} style={{ marginTop: space.sm }} />
          <SkeletonBlock width={90} height={12} radius={4} y={50} style={{ marginTop: space.xl }} />
          <SkeletonBlock width="100%" height={HIT * 2} radius={radius.card} y={70} style={{ marginTop: space.sm + 4 }} />
        </View>
      ) : null;
    }

    return (
      <>
        <Text style={styles.label}>{t('dayDetail.spent')}</Text>
        {currencies.length === 0 && IS_DESIGN ? (
          <EmptyState
            size="row"
            text={t('emptyRow.noExpenses')}
            link={t('emptyRow.add')}
            onPress={() => navigation.navigate('ExpenseForm', { date })}
          />
        ) : currencies.length === 0 ? (
          <View style={styles.quietCard}>
            <Text style={styles.emptyText}>{t('expenseStats.noneYet')}</Text>
          </View>
        ) : (
          // The whole card opens the breakdown, and the last row of it says
          // so in words. The old card had a chevron in its header and nothing
          // else to suggest the rest of it was a button.
          <Pressable
            onPress={() => navigation.navigate('ExpenseStats', { date })}
            style={({ pressed }) => [styles.moneyCard, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel={t('dayDetail.breakdown')}
          >
            {currencies.map((currency, i) => {
              const c = byCurrency[currency];
              return (
                <View key={currency} style={i > 0 && styles.otherCurrency}>
                  <Money
                    value={c.total}
                    currency={currency}
                    style={i === 0 ? styles.figure : styles.figureSecondary}
                  />
                  {/* The split is the answer to a question only a shared
                      household asks. Quiet metrics under the figure, not
                      two more boxes beside it. */}
                  {!isSolo && (
                    <View style={styles.splitRow}>
                      <Text style={styles.splitLabel}>{t('dayDetail.personal')}</Text>
                      <Money value={c.personalTotal} currency={currency} style={styles.splitValue} />
                      <View style={styles.splitDot} />
                      <Text style={styles.splitLabel}>{t('dayDetail.together')}</Text>
                      <Money value={c.togetherTotal} currency={currency} style={styles.splitValue} />
                    </View>
                  )}
                </View>
              );
            })}
            <View style={styles.breakdownRow}>
              <Text style={styles.breakdownText}>{t('dayDetail.breakdown')}</Text>
              <Ionicons name="chevron-forward" size={18} color={theme.primary} />
            </View>
          </Pressable>
        )}

        <View style={styles.sectionHead}>
          <Text style={[styles.label, { marginBottom: 0 }]}>{t('dayDetail.plans')}</Text>
          {sortedEvents.length > 0 && <Text style={styles.count}>{sortedEvents.length}</Text>}
        </View>

        {sortedEvents.length === 0 && IS_DESIGN ? (
          // One frog per screen: it is already over the expenses if those
          // are empty too.
          <EmptyState
            size="row"
            frog={currencies.length > 0}
            text={t('emptyRow.noPlans')}
            link={t('emptyRow.add')}
            onPress={() => navigation.navigate('EventForm', { date })}
          />
        ) : sortedEvents.length === 0 ? (
          <View style={styles.quietCard}>
            <Text style={styles.emptyText}>{t('dayDetail.nothingPlanned')}</Text>
          </View>
        ) : (
          <View style={styles.listCard}>
            {sortedEvents.map((e, i) => {
              const hasReminder = e.reminderEnabled && e.reminderAt;
              const meta = [e.type, e.notes].filter(Boolean).join(' · ');
              return (
                <Pressable
                  key={e._id}
                  onPress={() => navigation.navigate('EventForm', { date, eventId: e._id })}
                  style={({ pressed }) => [
                    styles.row,
                    { borderLeftColor: personColor(e.owner?.name) },
                    i > 0 && styles.rowDivided,
                    pressed && styles.pressed,
                  ]}
                  accessibilityRole="button"
                >
                  <Text style={[styles.time, !e.startTime && styles.allDay]}>
                    {e.startTime || t('agenda.allDayShort')}
                  </Text>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowTitle} numberOfLines={1}>{e.title}</Text>
                    {meta ? <Text style={styles.rowMeta} numberOfLines={1}>{meta}</Text> : null}
                    {!isSolo && <PersonTag name={e.owner?.name} textStyle={styles.person} />}
                  </View>
                  {hasReminder && (
                    <View style={styles.reminder}>
                      <Ionicons name="notifications-outline" size={13} color={theme.primary} />
                      <Text style={styles.reminderText}>{formatTime(new Date(e.reminderAt))}</Text>
                    </View>
                  )}
                </Pressable>
              );
            })}
          </View>
        )}
      </>
    );
  }

  return (
    <Screen title={formatLongDate(date, language)} showPrivacyToggle>
      <StaleNotice at={staleAt} />
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        {renderBody()}
      </ScrollView>

      <View style={styles.bar}>
        <Pressable
          style={({ pressed }) => [styles.action, pressed && styles.pressed]}
          onPress={() => navigation.navigate('ExpenseForm', { date })}
          accessibilityRole="button"
        >
          <Ionicons name="add" size={18} color={theme.primary} />
          <Text style={styles.actionText}>{t('nav.expenses')}</Text>
        </Pressable>
        <Pressable
          style={({ pressed }) => [styles.action, pressed && styles.pressed]}
          onPress={() => navigation.navigate('EventForm', { date })}
          accessibilityRole="button"
        >
          <Ionicons name="add" size={18} color={theme.primary} />
          <Text style={styles.actionText}>{t('nav.activityPlan')}</Text>
        </Pressable>
      </View>
    </Screen>
  );
}

function rank(currency) {
  const i = CURRENCY_ORDER.indexOf(currency);
  return i === -1 ? CURRENCY_ORDER.length : i;
}

function createStyles(theme) {
  // In the dark, surface and background are close enough to merge; the card
  // carries its own edge there and nowhere else.
  const edge = { borderWidth: theme.isDark ? 1 : 0, borderColor: theme.border };
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: theme.background },
    content: { padding: space.md, paddingBottom: space.lg },
    pressed: { opacity: 0.7 },

    label: { ...type.label, color: theme.textSecondary, marginBottom: space.sm + 2 },
    sectionHead: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.sm,
      marginTop: space.xl - space.sm,
      marginBottom: space.sm + 2,
    },
    count: { ...type.label, color: theme.primary },

    moneyCard: {
      backgroundColor: theme.surface,
      borderRadius: radius.card,
      paddingTop: space.md,
      paddingHorizontal: space.md,
      ...edge,
    },
    figure: { ...type.amountLarge, color: theme.text },
    figureSecondary: { ...type.amountMedium, color: theme.text },
    otherCurrency: { marginTop: space.sm + 4 },
    splitRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: space.xs + 2, marginTop: space.sm },
    splitLabel: { ...type.secondary, color: theme.textSecondary },
    splitValue: { ...type.amountSmall, fontSize: 13, color: theme.text },
    splitDot: { width: 3, height: 3, borderRadius: 1.5, backgroundColor: theme.textSecondary, marginHorizontal: space.xs },
    breakdownRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      minHeight: HIT,
      marginTop: space.md - 4,
      borderTopWidth: 1,
      borderTopColor: theme.border,
    },
    breakdownText: { ...type.bodyStrong, fontSize: 14, color: theme.primary },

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
    // A time is a figure, and tabular so 9:00 and 18:00 start at the same
    // place down the column. 44 is the width of the widest of them.
    time: { ...type.secondary, fontFamily: font.bodySemiBold, ...tabular, color: theme.text, minWidth: 44 },
    allDay: { fontFamily: font.body, fontSize: 12, color: theme.textSecondary },
    rowTitle: { ...type.bodyStrong, color: theme.text },
    rowMeta: { ...type.secondary, fontSize: 12, color: theme.textSecondary, marginTop: 1 },
    person: { ...type.secondary, fontFamily: font.bodySemiBold, fontSize: 12 },
    reminder: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
      paddingHorizontal: space.sm - 2,
      paddingVertical: 3,
      borderRadius: radius.control - 2,
      backgroundColor: hexToRgba(theme.primary, 0.12),
    },
    reminderText: { ...type.secondary, fontFamily: font.bodySemiBold, fontSize: 11, ...tabular, color: theme.primary },

    bar: {
      flexDirection: 'row',
      gap: space.sm + 2,
      paddingHorizontal: space.md,
      paddingTop: space.sm + 4,
      paddingBottom: space.lg - 2,
      backgroundColor: theme.background,
      borderTopWidth: 1,
      borderTopColor: theme.border,
    },
    action: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: space.xs + 2,
      height: 54,
      borderRadius: radius.card,
      backgroundColor: hexToRgba(theme.primary, 0.12),
    },
    actionText: { ...type.section, color: theme.primary },
  });
}
