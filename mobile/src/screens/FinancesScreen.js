import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, RefreshControl, Animated } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import client from '../api/client';
import { cachedGet, peekCache } from '../api/cachedGet';
import { dropMemory } from '../api/memoryCache';
import useHistory from '../api/useHistory';
import { useSettings } from '../context/SettingsContext';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { useHouseholds } from '../context/HouseholdContext';
import Screen from '../components/Screen';
import StaleNotice from '../components/StaleNotice';
import LoadFailed from '../components/LoadFailed';
import { useToast } from '../components/Toast';
import Money from '../components/AmountText';
import TransactionsSection from '../components/TransactionsSection';
import FinancesSkeleton from '../components/FinancesSkeleton';
import { useDeferredSkeleton } from '../components/Skeleton';
import useContentFade from '../components/useContentFade';
import { useDataEvents } from '../context/DataEventsContext';
import { usePersonColor } from '../context/PersonColorsContext';
import { formatMonthYear } from '../i18n/dateFormat';
import { localDateString, monthRange, inRange, dayOf, buildBuckets } from '../utils/money';
import { space, radius, type, HIT } from '../theme/scale';

const CURRENCY_ORDER = ['RSD', 'EUR', 'USD'];
const KINDS = ['expenses', 'income', 'savings'];
const NO_BUCKETS = { byCurrency: {}, byOwner: {} };

function emptyBucket() {
  return { income: 0, expenses: 0, netSavings: 0 };
}

function hexToRgba(hex, alpha) {
  const clean = hex.replace('#', '');
  const bigint = parseInt(clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean, 16);
  const r = (bigint >> 16) & 255;
  const g = (bigint >> 8) & 255;
  const b = bigint & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

// The household's other member, for the "theirs" tab. The member list is the
// one the colours are worked out from, so it is nearly always in memory.
function usePartner(userId) {
  const { activeId } = useHouseholds();
  const [users, setUsers] = useState(() => peekCache('/auth/users')?.users || null);
  useEffect(() => {
    let cancelled = false;
    cachedGet('/auth/users')
      .then((res) => {
        if (!cancelled) setUsers(res.data.users || []);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [activeId]);
  return (users || []).find((u) => u._id !== userId) || null;
}

// `embedded` means this screen is a face of Money rather than a destination of
// its own: it draws its body, and the title, the eye and the gear belong to the
// screen above it. See MoneyScreen.
//
// Every figure is worked out on the phone from the three money lists (see
// utils/money), so stepping to another month, person or currency redraws in
// the same frame. It used to refetch five endpoints for each month, and kept
// the previous month's figures on screen under the new month's name until
// they came back.
export default function FinancesScreen({ navigation, embedded = false }) {
  const personColor = usePersonColor();
  const { t, language, formatPlain } = useSettings();
  const { theme } = useTheme();
  const toast = useToast();
  const { emit } = useDataEvents();
  const { user } = useAuth();
  const { isSolo } = useHouseholds();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { lists, failed, staleAt, reload } = useHistory(KINDS);
  const partner = usePartner(user.id);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedCurrency, setSelectedCurrency] = useState('RSD');
  // 'combined' | 'mine' | 'partner' — visible tabs instead of a swipe carousel.
  const [viewTab, setViewTab] = useState('combined');
  // 0 = current month; negative values browse past months (entries from past
  // months become visible and editable). "Ukupno stanje" ignores this.
  const [monthOffset, setMonthOffset] = useState(0);
  const [fade, pulse] = useContentFade();
  const scrollRef = useRef(null);
  const sectionY = useRef(0);

  const loaded = !!(lists.expenses && lists.income && lists.savings);
  // Nothing could be read, not even from the cache. The screen says so
  // rather than pretending the household has no money in it.
  const loadFailed = !loaded && KINDS.some((kind) => failed[kind] && !lists[kind]);

  const { from, to } = monthRange(monthOffset);
  const today = localDateString(new Date());

  const monthData = useMemo(
    () =>
      loaded
        ? buildBuckets(inRange(lists.income, from, to), inRange(lists.savings, from, to), inRange(lists.expenses, from, to))
        : NO_BUCKETS,
    [loaded, lists, from, to]
  );
  // All time means up to today: an expense entered for next week has not
  // left the account yet. Income and savings count whole, as they always did.
  const allData = useMemo(
    () =>
      loaded
        ? buildBuckets(lists.income, lists.savings, lists.expenses.filter((e) => dayOf(e) <= today))
        : NO_BUCKETS,
    [loaded, lists, today]
  );

  function changeTab(next) {
    if (next === viewTab) return;
    setViewTab(next);
    pulse();
  }

  function changeCurrency(next) {
    if (next === selectedCurrency) return;
    setSelectedCurrency(next);
    pulse();
  }

  function changeMonth(delta) {
    setMonthOffset((o) => Math.min(o + delta, 0));
    pulse();
  }

  // Pulling down asks the server, whatever the cache thinks: it is what you do
  // when the other phone has just added something.
  async function onRefresh() {
    setRefreshing(true);
    dropMemory();
    await reload();
    setRefreshing(false);
  }

  // The confirmation dialog lives in TransactionsSection; this only performs
  // the delete once the user has confirmed. The event takes the row off every
  // screen showing it, this one included.
  async function handleDelete(type, id) {
    const kind = type === 'income' ? 'income' : 'expense';
    try {
      await client.delete(type === 'income' ? `/income/${id}` : `/expenses/${id}`);
      emit(kind, 'delete', { _id: id });
      toast.success(t(type === 'income' ? 'toast.incomeDeleted' : 'toast.expenseDeleted'));
    } catch (err) {
      // No response means the offline queue has it and it WILL be sent.
      if (err.queued) {
        emit(kind, 'delete', { _id: id });
        toast.success(t('toast.offline'));
      } else {
        toast.error(t('toast.deleteFailed'));
      }
    }
  }

  const currencies = [...new Set([...Object.keys(allData.byCurrency), ...Object.keys(monthData.byCurrency)])].sort(
    (a, b) => CURRENCY_ORDER.indexOf(a) - CURRENCY_ORDER.indexOf(b)
  );
  const currency = currencies.includes(selectedCurrency) ? selectedCurrency : currencies[0];

  const myColor = personColor(user.name);
  const partnerColor = partner ? personColor(partner.name) : theme.primary;
  const activeName = viewTab === 'mine' ? user.name : viewTab === 'partner' ? partner?.name : null;

  function bucketFor(data) {
    if (!currency) return emptyBucket();
    if (activeName) return data.byOwner[currency]?.[activeName] || emptyBucket();
    return data.byCurrency[currency] || emptyBucket();
  }

  const month = bucketFor(monthData);
  const all = bucketFor(allData);
  const remainingMonth = month.income - month.expenses - month.netSavings;
  // How much of what came in has gone out. Nothing in means nothing spent of
  // it, not everything.
  const spentRatio = month.income > 0 ? Math.min(1, month.expenses / month.income) : 0;
  const available = all.income - all.expenses - all.netSavings;

  const tabs = [
    { key: 'combined', label: t('finance.tabCombined'), color: theme.primary, dot: false },
    { key: 'mine', label: t('finance.tabMine'), color: myColor, dot: true },
    ...(partner ? [{ key: 'partner', label: partner.name, color: partnerColor, dot: true }] : []),
  ];

  const now = new Date();
  const shownMonth = new Date(now.getFullYear(), now.getMonth() + monthOffset, 1);
  const isCurrentMonth = monthOffset === 0;

  const showSkeleton = useDeferredSkeleton(!loaded && !loadFailed);

  return (
    <Screen title={t('nav.finances')} showBack={false} showPrivacyToggle bare={embedded}>
      <StaleNotice at={staleAt} />
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={{ padding: 16 }}
        // Without this the first tap on a search result only dismisses the
        // keyboard instead of opening the entry.
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        {/* Mounted for as long as the screen is — see useContentFade. The
            loading and failed states live inside it, never instead of it. */}
        <Animated.View style={{ opacity: fade }}>
        {!loaded ? (
          loadFailed ? (
            <LoadFailed onRetry={reload} />
          ) : showSkeleton ? (
            <View style={{ margin: -16 }}>
              <FinancesSkeleton />
            </View>
          ) : null
        ) : (
        <>
        {/* Mine, theirs, both. Alone there is only one answer, so the row
            would be three ways of saying the same thing. */}
        {!isSolo && (
          <View style={styles.personRow}>
            {tabs.map((tab) => {
              const active = viewTab === tab.key;
              return (
                <TouchableOpacity
                  key={tab.key}
                  style={[styles.personChip, active && { borderColor: tab.color, backgroundColor: hexToRgba(tab.color, 0.12) }]}
                  onPress={() => changeTab(tab.key)}
                  activeOpacity={0.7}
                >
                  {tab.dot && <View style={[styles.personChipDot, { backgroundColor: tab.color }]} />}
                  <Text style={[styles.personChipText, active && { color: tab.color, fontWeight: '700' }]}>{tab.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        )}

        {currencies.length === 0 ? (
          <Text style={styles.emptyText}>{t('finance.noneYet')}</Text>
        ) : (
          <>
            <View style={styles.monthNavRow}>
              <TouchableOpacity onPress={() => changeMonth(-1)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                <Ionicons name="chevron-back" size={24} color={theme.primary} />
              </TouchableOpacity>
              <View style={{ alignItems: 'center' }}>
                <Text style={styles.monthHeading}>{formatMonthYear(shownMonth, language)}</Text>
                {!isCurrentMonth && <Text style={styles.pastMonthNote}>{t('finance.pastMonth')}</Text>}
              </View>
              <TouchableOpacity
                onPress={() => changeMonth(1)}
                disabled={isCurrentMonth}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Ionicons name="chevron-forward" size={24} color={isCurrentMonth ? theme.border : theme.primary} />
              </TouchableOpacity>
            </View>

            {currencies.length > 1 && (
              <View style={styles.currencyPillsRow}>
                <View style={styles.currencyPills}>
                  {currencies.map((c) => {
                    const active = c === currency;
                    return (
                      <TouchableOpacity
                        key={c}
                        style={[styles.currencyPill, active && { backgroundColor: theme.primary }]}
                        onPress={() => changeCurrency(c)}
                        activeOpacity={0.7}
                      >
                        <Text style={[styles.currencyPillText, active && { color: '#fff', fontWeight: '700' }]}>{c}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            )}

            <View>
              {/* One figure, and then what it is against — the same shape as
                  Home, because the two screens answer halves of one question
                  and ought to look like they know that. */}
              <View style={styles.card}>
                <View style={styles.cardHead}>
                  <Text style={styles.label}>
                    {isCurrentMonth
                      ? t('finance.remainingThisMonth')
                      : `${t('finance.remainingInMonth')} · ${formatMonthYear(shownMonth, language)}`}
                  </Text>
                  <View style={{ flex: 1 }} />
                  <Text style={styles.sublabel}>{currency}</Text>
                </View>
                <Money
                  value={remainingMonth}
                  currency={currency}
                  style={[styles.hero, remainingMonth < 0 && { color: theme.danger }]}
                />
                <View style={styles.track}>
                  <View style={[styles.fill, { width: `${Math.round(spentRatio * 100)}%` }]} />
                </View>
                <Text style={[styles.sublabel, { marginTop: space.sm }]}>
                  {t('home.spentOf')}{' '}
                  <Text style={styles.strong}>{formatPlain(month.income)}</Text>
                </Text>
              </View>

              <View style={styles.metricsRow}>
                <View style={styles.metricBox}>
                  <Ionicons name="arrow-down-outline" size={16} color={theme.success} />
                  <Text style={styles.metricLabel}>{t('finance.income')}</Text>
                  <Money value={month.income} currency={currency} style={styles.metricValue} numberOfLines={1} />
                </View>
                <View style={styles.metricBox}>
                  <Ionicons name="arrow-up-outline" size={16} color={theme.danger} />
                  <Text style={styles.metricLabel}>{t('finance.expenses')}</Text>
                  <Money value={month.expenses} currency={currency} style={styles.metricValue} numberOfLines={1} />
                </View>
                <View style={styles.metricBox}>
                  <Ionicons name="wallet-outline" size={16} color={theme.primary} />
                  <Text style={styles.metricLabel}>
                    {month.netSavings >= 0 ? t('finance.toSavings') : t('finance.fromSavings')}
                  </Text>
                  <Money
                    value={Math.abs(month.netSavings)}
                    currency={currency}
                    style={styles.metricValue}
                    numberOfLines={1}
                  />
                </View>
              </View>

              <Text style={[styles.sectionTitle, { marginTop: 20 }]}>{t('finance.totalState')}</Text>
              <View style={styles.totalsCard}>
                <View style={styles.totalsRow}>
                  <View style={styles.totalsLabelWrap}>
                    <Ionicons name="cash-outline" size={17} color={theme.primary} />
                    <Text style={styles.totalsLabel}>{t('finance.available')}</Text>
                  </View>
                  <Money
                    value={available}
                    currency={currency}
                    style={[styles.totalsValue, { color: available >= 0 ? theme.success : theme.danger }]}
                  />
                </View>
                <View style={[styles.totalsRow, styles.totalsRowDivider]}>
                  <View style={styles.totalsLabelWrap}>
                    <Ionicons name="wallet-outline" size={17} color={theme.primary} />
                    <Text style={styles.totalsLabel}>{t('finance.totalSavings')}</Text>
                  </View>
                  <Money value={all.netSavings} currency={currency} style={styles.totalsValue} />
                </View>
              </View>
            </View>
          </>
        )}

        <View style={styles.actionsRow}>
          <TouchableOpacity style={styles.actionPrimary} onPress={() => navigation.navigate('IncomeForm')} activeOpacity={0.8}>
            <Ionicons name="add" size={18} color="#fff" />
            <Text style={styles.actionPrimaryText}>{t('finance.incomeSection')}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.actionSecondary} onPress={() => navigation.navigate('SavingsHome')} activeOpacity={0.8}>
            <Ionicons name="wallet-outline" size={18} color={theme.primary} />
            <Text style={styles.actionSecondaryText}>{t('finance.savings')}</Text>
          </TouchableOpacity>
        </View>

        <View onLayout={(e) => { sectionY.current = e.nativeEvent.layout.y; }}>
          <TransactionsSection
            expenses={lists.expenses}
            income={lists.income}
            monthFrom={from}
            monthTo={to}
            monthLabel={formatMonthYear(shownMonth, language)}
            ownerName={activeName}
            currency={currency}
            // The day the record belongs to, as the server stored it — not
            // that instant read through the phone's clock, which west of
            // Greenwich lands on the day before.
            onEditExpense={(e) => navigation.navigate('ExpenseForm', { date: dayOf(e), expense: e })}
            onEditIncome={(e) => navigation.navigate('IncomeForm', { entry: e })}
            onDeleted={handleDelete}
            onSearchFocus={() => scrollRef.current?.scrollTo({ y: sectionY.current - 8, animated: true })}
          />
        </View>
        <Text style={styles.hint}>{t('expenseStats.hint')}</Text>
        </>
        )}
        </Animated.View>
      </ScrollView>
    </Screen>
  );
}

function createStyles(theme) {
  // Every number here comes from the tokens. A screen reaching for 13 or 17 is
  // a screen drifting away from every other screen, and it shows up as the
  // vague, slightly-off feeling that cannot be pointed at.
  const card = {
    padding: space.lg - 4,
    backgroundColor: theme.surface,
    borderRadius: radius.card + 4,
    borderWidth: theme.isDark ? 1 : 0,
    borderColor: theme.border,
    shadowColor: '#07382F',
    shadowOpacity: theme.isDark ? 0 : 0.16,
    shadowRadius: 28,
    shadowOffset: { width: 0, height: 10 },
    elevation: theme.isDark ? 0 : 6,
  };

  return StyleSheet.create({
    card,
    cardHead: { flexDirection: 'row', alignItems: 'baseline', marginBottom: space.sm + 4 },
    label: { ...type.label, color: theme.textSecondary },
    sublabel: { ...type.secondary, color: theme.textSecondary },
    strong: { ...type.bodyStrong, fontSize: 13, color: theme.text },
    hero: { ...type.amountLarge, color: theme.text },
    track: { height: 8, borderRadius: 4, backgroundColor: theme.border, marginTop: space.md - 2, overflow: 'hidden' },
    fill: { height: 8, borderRadius: 4, backgroundColor: theme.primary },

    // Mine, theirs, both. Alone there is one answer, so the row does not show.
    personRow: { flexDirection: 'row', gap: space.sm, marginBottom: space.md },
    personChip: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: space.xs + 2,
      height: HIT - 10,
      borderRadius: radius.pill,
      borderWidth: 1.5,
      borderColor: theme.border,
      backgroundColor: theme.surface,
    },
    personChipDot: { width: 8, height: 8, borderRadius: 4 },
    personChipText: { ...type.secondary, color: theme.textSecondary },

    monthNavRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: space.sm + 4 },
    monthHeading: { ...type.section, color: theme.text },
    pastMonthNote: { ...type.secondary, fontSize: 11, color: theme.warning || '#BA7517', marginTop: 2 },

    currencyPillsRow: { flexDirection: 'row', justifyContent: 'flex-end' },
    currencyPills: {
      flexDirection: 'row',
      backgroundColor: theme.surface,
      borderRadius: radius.pill,
      padding: 3,
      marginBottom: space.sm + 2,
    },
    currencyPill: { paddingVertical: space.xs, paddingHorizontal: space.sm + 4, borderRadius: radius.control + 2 },
    currencyPillText: { ...type.bodyStrong, fontSize: 12, color: theme.textSecondary },

    // Income, spent, saved. Quiet on purpose: the figure above is the answer,
    // these are the working.
    metricsRow: { flexDirection: 'row', gap: space.sm, marginTop: space.sm + 4 },
    metricBox: {
      flex: 1,
      backgroundColor: theme.surface,
      borderRadius: radius.card,
      borderWidth: theme.isDark ? 1 : 0,
      borderColor: theme.border,
      paddingVertical: space.md - 4,
      paddingHorizontal: space.sm - 2,
      alignItems: 'center',
    },
    metricLabel: { ...type.secondary, fontSize: 11, color: theme.textSecondary, marginTop: space.xs },
    metricValue: { ...type.amountSmall, color: theme.text, marginTop: 2 },

    sectionTitle: { ...type.label, color: theme.textSecondary, marginBottom: space.sm + 2 },
    totalsCard: { ...card, paddingVertical: space.xs, paddingHorizontal: space.md - 2 },
    totalsRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: space.md - 4 },
    totalsRowDivider: { borderTopWidth: 1, borderTopColor: theme.border },
    totalsLabelWrap: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
    totalsLabel: { ...type.body, color: theme.textSecondary },
    totalsValue: { ...type.amountSmall, fontSize: 16, color: theme.text },

    actionsRow: { flexDirection: 'row', gap: space.sm + 2, marginTop: space.lg - 4 },
    actionPrimary: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: space.xs + 2,
      backgroundColor: theme.primary,
      borderRadius: radius.card,
      height: HIT,
    },
    actionPrimaryText: { ...type.section, fontSize: 14, color: theme.isDark ? '#06201A' : '#FFFFFF' },
    actionSecondary: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: space.xs + 2,
      backgroundColor: theme.surface,
      borderRadius: radius.card,
      height: HIT,
      borderWidth: 1.5,
      borderColor: theme.border,
    },
    actionSecondaryText: { ...type.section, fontSize: 14, color: theme.primary },

    emptyText: { ...type.secondary, color: theme.textSecondary, marginBottom: space.sm },
    hint: { ...type.secondary, color: theme.textSecondary, textAlign: 'center', marginVertical: space.md },
  });
}
