import { useCallback, useMemo, useRef, useState } from 'react';
import { View, Text, Pressable, SectionList, TextInput, RefreshControl, Alert, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import client from '../api/client';
import { dropMemory } from '../api/memoryCache';
import useHistory from '../api/useHistory';
import { useSettings } from '../context/SettingsContext';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { useOfflineQueue } from '../context/OfflineQueueContext';
import { useHouseholds } from '../context/HouseholdContext';
import { useDataEvents } from '../context/DataEventsContext';
import { usePersonColor } from '../context/PersonColorsContext';
import { useCategories } from '../context/CategoriesContext';
import Screen from '../components/Screen';
import AddButton from '../components/buttons/AddButton';
import StaleNotice from '../components/StaleNotice';
import LoadFailed from '../components/LoadFailed';
import EmptyState, { COMPACT_ACTION } from '../components/EmptyState';
import FinancesSkeleton from '../components/FinancesSkeleton';
import { useDeferredSkeleton } from '../components/Skeleton';
import { useToast } from '../components/Toast';
import Money from '../components/AmountText';
import JarStrip from '../components/money/JarStrip';
import JarSheet from '../components/money/JarSheet';
import FeedRow from '../components/money/FeedRow';
import useJars from '../components/money/useJars';
import { Initial, Pair, Plain, savingsGold } from '../components/money/parts';
import { formatMonthYear, formatDayHeader } from '../i18n/dateFormat';
import { localDateString, monthRange, inRange, dayOf, buildBuckets } from '../utils/money';
import { buildFeed } from '../utils/moneyFeed';
import { pendingRecords } from '../utils/queuedEntry';
import { jarKeyOf } from '../utils/jars';
import useKeyboardHeight from '../utils/useKeyboardHeight';
import useOnceHint from '../utils/useOnceHint';
import { space, radius, type, font, HIT, tabular } from '../theme/scale';

const CURRENCY_ORDER = ['RSD', 'EUR', 'USD'];
const KINDS = ['expenses', 'income', 'savings'];
const FILTERS = [
  { key: 'all', label: 'finance.filter.all' },
  { key: 'expense', label: 'finance.filter.expense' },
  { key: 'income', label: 'finance.filter.income' },
  { key: 'savings', label: 'money.filterSavings' },
];
const EMPTY = { income: 0, expenses: 0, netSavings: 0 };
// What an empty month says under each filter.
const EMPTY_KIND = { expense: 'empty.monthExpenses', income: 'empty.monthIncome', savings: 'empty.monthSavings' };
const EMPTY_TEXT = { expense: 'empty.monthExpensesSub', income: 'empty.monthIncomeSub', savings: 'empty.monthSavingsSub' };

// Money, "now", as the redesign has it: the month in one card, the jars in one
// row, then the list at once — spending, income and savings in one stream.
//
// The list is a SectionList, so a long history is drawn as it is scrolled to
// rather than all at once; the old screen drew every row of the month and
// asked for "show more" past a hundred. Everything above the list is its
// header and scrolls away with it.
export default function MoneyFeedScreen({ navigation }) {
  const { t, language } = useSettings();
  const { theme } = useTheme();
  const { user } = useAuth();
  const { isSolo, activeId } = useHouseholds();
  const { pending } = useOfflineQueue();
  const { emit } = useDataEvents();
  const toast = useToast();
  const personColor = usePersonColor();
  const { expenseCategories } = useCategories();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const gold = savingsGold(theme);
  const { lists, failed, staleAt, reload } = useHistory(KINDS);

  const [monthOffset, setMonthOffset] = useState(0);
  const [who, setWho] = useState('all');
  const [selectedCurrency, setSelectedCurrency] = useState('RSD');
  const [kind, setKind] = useState('all');
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [sheet, setSheet] = useState(null);
  const [jarHint, dismissJarHint] = useOnceHint('moneyJars');
  const listRef = useRef(null);
  const filterY = useRef(0);
  const keyboard = useKeyboardHeight();

  const loaded = !!(lists.expenses && lists.income && lists.savings);
  // Nothing has ever been entered in this household. The month card, the
  // jars and the filters would all be zeros and switches over nothing, with
  // the one useful sentence pushed under them all; one start card says it.
  const nothingYet = loaded && lists.income.length === 0 && lists.expenses.length === 0 && lists.savings.length === 0 && !pending.some((e) => e.household === activeId && e.method === 'post');
  const loadFailed = !loaded && KINDS.some((k) => failed[k] && !lists[k]);
  const showSkeleton = useDeferredSkeleton(!loaded && !loadFailed);

  const { from, to } = monthRange(monthOffset);
  const today = localDateString(new Date());
  const now = new Date();
  const shownMonth = new Date(now.getFullYear(), now.getMonth() + monthOffset, 1);
  const isCurrentMonth = monthOffset === 0;

  const monthData = useMemo(
    () => (loaded ? buildBuckets(inRange(lists.income, from, to), inRange(lists.savings, from, to), inRange(lists.expenses, from, to)) : null),
    [loaded, lists, from, to]
  );
  const allData = useMemo(
    () => (loaded ? buildBuckets(lists.income, lists.savings, lists.expenses.filter((e) => dayOf(e) <= today)) : null),
    [loaded, lists, today]
  );

  const currencies = useMemo(() => {
    if (!monthData) return [];
    return [...new Set([...Object.keys(allData.byCurrency), ...Object.keys(monthData.byCurrency)])].sort(
      (a, b) => CURRENCY_ORDER.indexOf(a) - CURRENCY_ORDER.indexOf(b)
    );
  }, [monthData, allData]);
  const currency = currencies.includes(selectedCurrency) ? selectedCurrency : currencies[0] || selectedCurrency;

  const { jars, members, people } = useJars(lists.savings, currency, from, to);
  const partner = members.find((m) => m._id !== user.id) || null;
  const ownerName = who === 'mine' ? user.name : who === 'partner' ? partner?.name : null;

  function bucket(data) {
    if (!data) return EMPTY;
    if (ownerName) return data.byOwner[currency]?.[ownerName] || EMPTY;
    return data.byCurrency[currency] || EMPTY;
  }
  const month = bucket(monthData);
  const all = bucket(allData);
  const remaining = month.income - month.expenses - month.netSavings;
  const available = all.income - all.expenses - all.netSavings;
  const base = Math.max(month.income, month.expenses + Math.max(0, month.netSavings), 1);
  const spentPart = month.expenses / base;
  const savedPart = Math.max(0, month.netSavings) / base;

  // What waits for a connection stands in the list with everything else, and
  // is left out of every sum until the server has it.
  const shown = useMemo(() => {
    if (!loaded || !pending.length) return lists;
    const extra = pendingRecords(pending, { household: activeId, user, members });
    return Object.fromEntries(KINDS.map((k) => [k, extra[k].length ? [...lists[k], ...extra[k]] : lists[k]]));
  }, [loaded, lists, pending, activeId, user, members]);
  const sections = useMemo(
    () => (loaded ? buildFeed(shown, { kind, currency, ownerName, from, to, query: searchOpen ? query : '' }) : []),
    [loaded, shown, kind, currency, ownerName, from, to, query, searchOpen]
  );

  const jarLabel = useCallback(
    (entry) => {
      const key = jarKeyOf(entry);
      return jars.find((j) => j.key === key)?.label || (entry.type === 'together' ? t('jar.together') : entry.owner?.name || '?');
    },
    [jars, t]
  );

  async function onRefresh() {
    setRefreshing(true);
    dropMemory();
    await reload();
    setRefreshing(false);
  }

  const remove = useCallback(
    (row) => {
      const url = { expense: '/expenses', income: '/income', savings: '/savings' }[row.type];
      const event = { expense: 'expense', income: 'income', savings: 'savings' }[row.type];
      const done = { expense: 'toast.expenseDeleted', income: 'toast.incomeDeleted', savings: 'toast.savingsDeleted' }[row.type];
      const ask = { expense: 'finance.deleteExpenseConfirm', income: 'finance.deleteConfirm', savings: 'savings.deleteConfirm' }[row.type];
      Alert.alert(t('common.delete'), t(ask), [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('common.delete'),
          style: 'destructive',
          onPress: async () => {
            try {
              await client.delete(`${url}/${row.id}`);
              emit(event, 'delete', { _id: row.id });
              toast.success(t(done));
            } catch (err) {
              if (err.queued) {
                emit(event, 'delete', { _id: row.id });
                toast.success(t('toast.offline'));
              } else toast.error(t('toast.deleteFailed'));
            }
          },
        },
      ]);
    },
    [emit, t, toast]
  );

  const open = useCallback(
    (row) => {
      const e = row.raw;
      if (e.pending) navigation.navigate('Unsent');
      else if (row.type === 'expense') navigation.navigate('ExpenseForm', { date: dayOf(e), expense: e });
      else if (row.type === 'income') navigation.navigate('IncomeForm', { entry: e });
      else setSheet({ key: jarKeyOf(e), direction: e.direction, entry: e });
    },
    [navigation]
  );

  const renderItem = useCallback(
    ({ item, index, section }) => (
      <FeedRow
        row={item}
        first={index === 0}
        last={index === section.data.length - 1}
        categories={expenseCategories}
        jarLabel={jarLabel}
        personColor={personColor}
        onPress={() => open(item)}
        onLongPress={item.raw.pending ? undefined : () => remove(item)}
      />
    ),
    [expenseCategories, jarLabel, personColor, open, remove]
  );

  const renderSectionHeader = useCallback(
    ({ section }) => (
      <View style={styles.dayHead}>
        <Text style={styles.dayLabel}>{formatDayHeader(section.date, language)}</Text>
        {section.total !== 0 ? (
          <Plain value={section.total} signed style={[styles.dayTotal, section.total > 0 && { color: theme.success }]} />
        ) : null}
      </View>
    ),
    [styles, language, theme.success]
  );

  const whoButtons = [
    { key: 'all', node: <Pair people={people.length ? people : [{ name: user.name, color: personColor(user.name) }]} size={20} ring={theme.surface} /> },
    { key: 'mine', node: <Initial name={user.name} color={personColor(user.name)} size={20} /> },
    ...(partner ? [{ key: 'partner', node: <Initial name={partner.name} color={personColor(partner.name)} size={20} /> }] : []),
  ];

  const header = nothingYet ? (
    <View style={styles.startCard}>
      <EmptyState pose="wave" title={t('emptyT.moneyStart')} text={t('empty.moneyStart')}>
        <AddButton label={t('money.addIncome')} icon="arrowDown" onPress={() => navigation.navigate('IncomeForm')} />
        <AddButton label={t('money.addExpense')} filled accessibilityLabel={t('nav.addExpense')} onPress={() => navigation.navigate('ExpenseForm', { date: today })} />
      </EmptyState>
    </View>
  ) : loaded ? (
    <View style={{ gap: space.sm + 4, paddingBottom: space.xs }}>
      <View style={styles.monthRow}>
        <Pressable onPress={() => setMonthOffset((o) => o - 1)} style={styles.monthArrow} accessibilityRole="button" accessibilityLabel={t('money.prevMonth')}>
          <Ionicons name="chevron-back" size={20} color={theme.textSecondary} />
        </Pressable>
        <Text style={styles.monthText}>{formatMonthYear(shownMonth, language)}</Text>
        <Pressable
          onPress={() => setMonthOffset((o) => Math.min(o + 1, 0))}
          disabled={isCurrentMonth}
          style={styles.monthArrow}
          accessibilityRole="button"
          accessibilityLabel={t('money.nextMonth')}
        >
          <Ionicons name="chevron-forward" size={20} color={isCurrentMonth ? theme.border : theme.textSecondary} />
        </Pressable>
        <View style={{ flex: 1 }} />
        {!isSolo && (
          <View style={styles.whoTrack}>
            {whoButtons.map((b) => {
              const on = who === b.key;
              return (
                <Pressable
                  key={b.key}
                  onPress={() => setWho(b.key)}
                  style={[styles.who, on && styles.whoOn]}
                  hitSlop={{ top: 4, bottom: 4 }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={b.key === 'all' ? t('finance.tabCombined') : b.key === 'mine' ? t('finance.tabMine') : partner?.name}
                >
                  {b.node}
                </Pressable>
              );
            })}
          </View>
        )}
      </View>

      {currencies.length > 1 && (
        <View style={styles.chipRow}>
          {currencies.map((c) => (
            <Pressable key={c} onPress={() => setSelectedCurrency(c)} style={[styles.chip, c === currency && styles.chipOn]} accessibilityRole="button">
              <Text style={[styles.chipText, c === currency && styles.chipTextOn]}>{c}</Text>
            </Pressable>
          ))}
        </View>
      )}

      <View style={styles.card}>
        <Text style={styles.label}>
          {isCurrentMonth ? t('finance.remainingThisMonth') : `${t('finance.remainingInMonth')} · ${formatMonthYear(shownMonth, language)}`}
        </Text>
        <View style={styles.heroRow}>
          <Plain value={remaining} style={[styles.hero, remaining < 0 && { color: theme.danger }]} numberOfLines={1} adjustsFontSizeToFit />
          <Text style={styles.heroCurrency}>{currency}</Text>
        </View>
        <View style={styles.bar}>
          {month.income === 0 && month.expenses === 0 && month.netSavings === 0 ? null : (
          <>
          <View style={{ flex: spentPart, backgroundColor: theme.isDark ? '#C9D3CE' : '#5C6B65' }} />
          {savedPart > 0 && <View style={{ flex: savedPart, backgroundColor: gold, marginLeft: 2 }} />}
          <View style={{ flex: Math.max(0, 1 - spentPart - savedPart), backgroundColor: theme.primary, marginLeft: 2 }} />
          </>
          )}
        </View>
        <View style={styles.figures}>
          {[
            { label: t('finance.income'), value: month.income, color: theme.primary },
            { label: t('finance.expenses'), value: month.expenses, color: theme.isDark ? '#C9D3CE' : '#5C6B65' },
            { label: month.netSavings >= 0 ? t('finance.toSavings') : t('finance.fromSavings'), value: Math.abs(month.netSavings), color: gold },
          ].map((f) => (
            <View key={f.label} style={{ flex: 1, minWidth: 0 }}>
              <View style={styles.figLabelRow}>
                <View style={[styles.swatch, { backgroundColor: f.color }]} />
                <Text style={styles.figLabel} numberOfLines={1}>{f.label}</Text>
              </View>
              <Plain value={f.value} style={styles.figValue} numberOfLines={1} adjustsFontSizeToFit />
            </View>
          ))}
        </View>
        <Text style={styles.available}>
          {`${t('money.availableAll')} `}
          <Money value={available} currency={currency} style={[styles.availableStrong, available < 0 && { color: theme.danger }]} />
        </Text>
      </View>

      {jars.length > 0 && (
        <JarStrip
          jars={jars}
          hint={jarHint}
          onDismissHint={dismissJarHint}
          onOpen={(jar) => {
            if (jarHint) dismissJarHint();
            navigation.navigate('Jar', { key: jar.key, currency });
          }}
          onDeposit={(jar) => {
            if (jarHint) dismissJarHint();
            setSheet({ key: jar.key, direction: 'deposit' });
          }}
        />
      )}

      <View style={styles.filterRow} onLayout={(e) => { filterY.current = e.nativeEvent.layout.y; }}>
        {/* Search sits first: the right end of this row is where the add buttons float. */}
        <Pressable
          onPress={() => {
            setSearchOpen((o) => !o);
            setQuery('');
          }}
          style={[styles.chip, styles.searchChip, searchOpen && styles.chipOn]}
          accessibilityRole="button"
          accessibilityLabel={searchOpen ? t('money.closeSearch') : t('money.search')}
        >
          <Ionicons name={searchOpen ? 'close' : 'search'} size={17} color={searchOpen ? theme.primary : theme.textSecondary} />
        </Pressable>
        {FILTERS.map((f) => {
          const on = kind === f.key;
          return (
            <Pressable key={f.key} onPress={() => setKind(f.key)} style={[styles.chip, on && styles.chipOn]} accessibilityRole="button" accessibilityState={{ selected: on }}>
              <Text style={[styles.chipText, on && styles.chipTextOn]}>{t(f.label)}</Text>
            </Pressable>
          );
        })}
      </View>

      {searchOpen && (
        <View style={styles.searchBox}>
          <Ionicons name="search" size={16} color={theme.textSecondary} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            autoFocus
            // The search sits low on a long page; bring it to the top so the
            // results are above the keyboard, not under it. The delay lets the
            // keyboard finish resizing the screen first.
            onFocus={() => setTimeout(() => listRef.current?.getScrollResponder()?.scrollTo({ y: Math.max(0, filterY.current - space.sm), animated: true }), 250)}
            placeholder={t('finance.searchPlaceholder')}
            placeholderTextColor={theme.textSecondary}
            style={styles.searchInput}
            returnKeyType="search"
          />
        </View>
      )}
      {searchOpen && query.trim() !== '' && (
        <Text style={styles.scope}>{t('finance.searchResults', { count: sections.reduce((n, s) => n + s.data.length, 0) })}</Text>
      )}
    </View>
  ) : null;

  return (
    <Screen title={t('nav.finances')} showBack={false} bare>
      <StaleNotice at={staleAt} />
      {!loaded ? (
        <View style={{ padding: space.md }}>
          {loadFailed ? <LoadFailed onRetry={reload} /> : showSkeleton ? <View style={{ margin: -space.md }}><FinancesSkeleton /></View> : null}
        </View>
      ) : (
        <View style={{ flex: 1 }}>
          <SectionList
            ref={listRef}
            sections={sections}
            keyExtractor={(item) => `${item.type}-${item.id}`}
            renderItem={renderItem}
            renderSectionHeader={renderSectionHeader}
            stickySectionHeadersEnabled={false}
            ListHeaderComponent={header}
            ListEmptyComponent={
              nothingYet ? null : searchOpen && query.trim() ? (
                <EmptyState
                  size="compact"
                  pose="search"
                  title={t('emptyT.search', { query: query.trim() })}
                  text={t('empty.search')}
                  action={<AddButton label={t('empty.clearSearch')} icon={null} onPress={() => setQuery('')} style={COMPACT_ACTION} />}
                />
              ) : (
                <EmptyState
                  size="compact"
                  title={t(EMPTY_KIND[kind] || 'money.monthEmpty')}
                  text={t(EMPTY_TEXT[kind] || 'empty.monthAll')}
                />
              )
            }
            ListFooterComponent={sections.length > 0 ? <Text style={styles.hint}>{t('expenseStats.hint')}</Text> : null}
            // Room under the last row for the buttons floating over the list.
            contentContainerStyle={{ paddingHorizontal: space.md, paddingTop: space.xs, paddingBottom: 76 }}
            keyboardShouldPersistTaps="handled"
            initialNumToRender={12}
            windowSize={9}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
          />
          {/* Out of the way while typing a search; the keyboard needs the room. */}
          {keyboard === 0 && !nothingYet && (
          <View style={styles.addRow} pointerEvents="box-none">
            <AddButton label={t('money.addIncome')} icon="arrowDown" floating onPress={() => navigation.navigate('IncomeForm')} />
            <AddButton
              label={t('money.addExpense')}
              filled
              floating
              accessibilityLabel={t('nav.addExpense')}
              onPress={() => navigation.navigate('ExpenseForm', { date: today })}
            />
          </View>
          )}
        </View>
      )}

      {sheet && (
        <JarSheet
          visible
          onClose={() => setSheet(null)}
          jars={jars}
          entries={lists.savings || []}
          startKey={sheet.key}
          startDirection={sheet.direction}
          entry={sheet.entry}
        />
      )}
    </Screen>
  );
}

function createStyles(theme) {
  return StyleSheet.create({
    monthRow: { flexDirection: 'row', alignItems: 'center' },
    monthArrow: { width: 40, height: HIT, alignItems: 'center', justifyContent: 'center' },
    monthText: { fontFamily: font.display, fontSize: 15, color: theme.text },
    whoTrack: {
      flexDirection: 'row',
      gap: 2,
      padding: 2,
      borderRadius: radius.pill,
      backgroundColor: theme.surface,
      borderWidth: 1,
      borderColor: theme.border,
    },
    who: { height: 38, minWidth: 44, paddingHorizontal: space.sm, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
    whoOn: { backgroundColor: theme.primaryLight, borderWidth: 1.5, borderColor: theme.primary },

    card: {
      backgroundColor: theme.surface,
      borderRadius: radius.card + 4,
      borderWidth: theme.isDark ? 1 : 0,
      borderColor: theme.border,
      padding: space.md,
    },
    label: { ...type.label, color: theme.textSecondary },
    heroRow: { flexDirection: 'row', alignItems: 'baseline', gap: 6, marginTop: 6 },
    hero: { fontFamily: font.display, fontSize: 34, lineHeight: 38, color: theme.text, ...tabular, flexShrink: 1 },
    heroCurrency: { ...type.secondary, color: theme.textSecondary },
    bar: { flexDirection: 'row', height: 8, borderRadius: 4, overflow: 'hidden', marginVertical: space.sm + 4, backgroundColor: theme.isDark ? '#212C27' : theme.background },
    figures: { flexDirection: 'row', gap: space.sm },
    figLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    swatch: { width: 7, height: 7, borderRadius: 2 },
    figLabel: { ...type.secondary, fontSize: 11, color: theme.textSecondary, flexShrink: 1 },
    figValue: { fontFamily: font.display, fontSize: 15, lineHeight: 20, color: theme.text, ...tabular },
    available: { ...type.secondary, fontSize: 12, color: theme.textSecondary, marginTop: space.sm + 2 },
    availableStrong: { fontFamily: font.bodySemiBold, fontSize: 12, color: theme.text, ...tabular },

    filterRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    chipRow: { flexDirection: 'row', gap: 6 },
    chip: {
      height: 38,
      paddingHorizontal: space.sm + 4,
      borderRadius: 19,
      borderWidth: 1.5,
      borderColor: theme.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    searchChip: { width: 42, paddingHorizontal: 0 },
    chipOn: { borderColor: theme.primary, backgroundColor: theme.primaryLight },
    chipText: { fontFamily: font.body, fontSize: 13, color: theme.textSecondary },
    chipTextOn: { fontFamily: font.bodySemiBold, color: theme.primary },
    searchBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.sm,
      height: HIT,
      paddingHorizontal: space.sm + 4,
      borderRadius: radius.control + 2,
      backgroundColor: theme.surface,
      borderWidth: 1,
      borderColor: theme.border,
    },
    searchInput: { ...type.body, flex: 1, color: theme.text, padding: 0 },
    scope: { ...type.secondary, fontSize: 12, color: theme.textSecondary },

    dayHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', paddingTop: space.md - 2, paddingBottom: 6, paddingHorizontal: 2 },
    dayLabel: { ...type.label, color: theme.textSecondary },
    dayTotal: { fontFamily: font.displayMedium, fontSize: 12, color: theme.textSecondary, ...tabular },
    startCard: {
      marginTop: space.md,
      backgroundColor: theme.surface,
      borderRadius: radius.card + 4,
      borderWidth: 1,
      borderColor: theme.border,
    },
    hint: { ...type.secondary, fontSize: 12, color: theme.textSecondary, textAlign: 'center', marginTop: space.md },

    // Two slim pills floating at the bottom right, over the list: no bar
    // across the screen, so one more transaction shows above them.
    addRow: { position: 'absolute', right: space.md, bottom: space.md, flexDirection: 'row', gap: space.sm },
  });
}
