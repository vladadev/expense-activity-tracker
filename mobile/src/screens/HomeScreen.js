import React, { useCallback, useMemo, useState } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet, useWindowDimensions, RefreshControl } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { cachedGet } from '../api/cachedGet';
import { dropMemory } from '../api/memoryCache';
import { inRange, leadingCurrency } from '../utils/money';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import { useTheme } from '../context/ThemeContext';
import AddButton from '../components/buttons/AddButton';
import { useHouseholds } from '../context/HouseholdContext';
import { usePersonColor, useHouseholdPeople } from '../context/PersonColorsContext';
import { monthByPerson } from '../utils/monthByPerson';
import PondScene from '../components/pond/PondScene';
import { ON_WATER, ON_WATER_HALO, useStatusBarOnWater } from '../components/pond/onWater';
import Frog from '../components/pond/Frog';
import { homePondLayout } from '../components/pond/pondWaterScene';
import { FOOT_LINE } from '../components/pond/frogShapes';
import HouseholdChip from '../components/HouseholdChip';
import NotificationBell from '../components/NotificationBell';
import ProfileButton from '../components/ProfileButton';
import Money from '../components/AmountText';
import LoadFailed from '../components/LoadFailed';
import EmptyState, { PondPad } from '../components/EmptyState';
import StaleNotice from '../components/StaleNotice';
import { SkeletonBlock, useDeferredSkeleton } from '../components/Skeleton';
import FirstStepsCard from '../components/home/FirstStepsCard';
import AskedCard from '../components/household/AskedCard';
import { decideFirstSteps, stepsDone, stepsSince, firstStepsKey } from '../utils/firstSteps';
import { space, radius, type, HIT } from '../theme/scale';
import { Ionicons } from '@expo/vector-icons';

// The screen the app opens on.
//
// It answers one question — where do we stand, and what is coming — because
// neither of the two halves of this app could answer it alone. Opening on the
// calendar said this was a planner with money bolted on; opening on the
// finances said the opposite. It is for both, equally.
//
// The pond takes the top, where the greeting is, and fades out before the
// first figure. The month sits on solid ground above it: the scene is behind
// the app, never behind a number.

const SCENE_RATIO = 0.46;

// Big enough to have a face at arm's length, small enough to leave the pad it
// sits on visible in front of it.
const FROG_SIZE = 96;

function localDay(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function monthRange(now) {
  const from = new Date(now.getFullYear(), now.getMonth(), 1);
  const to = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  return { from: localDay(from), to: localDay(to), daysLeft: to.getDate() - now.getDate() };
}

// Morning, afternoon or evening, from the phone's own clock. Not a detail
// worth a round trip, and wrong by an hour matters less than a greeting that
// says good morning at nine at night.
function greetingKey(hour) {
  if (hour < 5) return 'home.greetNight';
  if (hour < 12) return 'home.greetMorning';
  if (hour < 18) return 'home.greetDay';
  return 'home.greetEvening';
}


// Households whose last first step went in during this session: they get the
// cheering row until the app is opened again.
const CELEBRATED = new Set();
export default function HomeScreen({ navigation }) {
  const { t, formatPlain, currency: preferredCurrency } = useSettings();
  const { theme } = useTheme();
  const { user } = useAuth();
  const { activeId, active, requests: asked } = useHouseholds();
  const personColor = usePersonColor();
  const people = useHouseholdPeople();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const styles = useMemo(() => createStyles(theme), [theme]);
  // The pond runs up under the status bar here, and the theme asks for dark
  // icons by day — on the darkest thing in the app.
  useStatusBarOnWater();

  const [spent, setSpent] = useState(0);
  const [earned, setEarned] = useState(0);
  // The month's records themselves, for the split by person under the total.
  const [records, setRecords] = useState({ expenses: [], income: [] });
  const [today, setToday] = useState([]);
  const [tomorrow, setTomorrow] = useState([]);
  const [currency, setCurrency] = useState('RSD');
  const [loaded, setLoaded] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [staleAt, setStaleAt] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  // The first-steps card: { variant, done } while it is wanted, else null.
  const [steps, setSteps] = useState(null);

  const now = new Date();
  const { from, to, daysLeft } = monthRange(now);
  const todayKey = localDay(now);
  const tomorrowKey = localDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));

  const viewerId = user?.id ?? user?._id;
  const stepsKey = viewerId && active ? firstStepsKey(viewerId, active.id) : null;
  // Whether this household is new to the person looking, and how far they
  // are. Read after the month, never before it: the card must not hold the
  // screen up, and a failure here only means the card is not shown.
  const loadSteps = useCallback(
    async (income) => {
      if (!stepsKey || !active) return setSteps(null);
      try {
        const stored = await AsyncStorage.getItem(stepsKey);
        const decision = decideFirstSteps({ stored, joinedAt: active.joinedAt, memberCount: active.memberCount });
        if (decision.store) AsyncStorage.setItem(stepsKey, decision.store).catch(() => {});
        if (!decision.show) return setSteps(CELEBRATED.has(stepsKey) ? { celebrate: true, done: { income: true, expense: true } } : null);
        const since = await cachedGet('/expenses', { params: { from: stepsSince(active.joinedAt) } });
        const done = stepsDone({
          variant: decision.variant,
          viewerId,
          memberCount: active.memberCount,
          income,
          expenses: since.data.expenses || [],
        });
        if (done.all) {
          // The last step just went in: say so once, with the frog cheering,
          // for the rest of this session. Stored as done, so the next time
          // the app opens it is the plain month card again.
          AsyncStorage.setItem(stepsKey, 'done').catch(() => {});
          CELEBRATED.add(stepsKey);
          return setSteps({ variant: decision.variant, done, celebrate: true });
        }
        setSteps({ variant: decision.variant, done });
      } catch (e) {
        setSteps(null);
      }
    },
    [stepsKey, active, viewerId]
  );

  function hideSteps() {
    setSteps(null);
    if (stepsKey) CELEBRATED.delete(stepsKey);
    if (stepsKey) AsyncStorage.setItem(stepsKey, 'done').catch(() => {});
  }

  function openStep(key) {
    if (key === 'income') navigation.navigate('IncomeForm');
    else if (key === 'expense') navigation.navigate('ExpenseForm', { date: todayKey, guided: true });
    else navigation.navigate('Settings', { screen: 'Household', params: { invite: true } });
  }

  const load = useCallback(async () => {
    try {
      const [expensesRes, incomeRes, todayRes, tomorrowRes] = await Promise.all([
        cachedGet('/expenses', { params: { from, to } }),
        cachedGet('/income'),
        cachedGet('/events', { params: { date: todayKey } }),
        cachedGet('/events', { params: { date: tomorrowKey } }),
      ]);

      const expenses = expensesRes.data.expenses || [];
      const monthIncome = inRange(incomeRes.data.entries || [], from, to);
      // One currency, never a sum across them. This used to add every
      // expense's amount together and label it with whichever currency the
      // newest expense was in, so a 100-dollar dinner read as 100 dinars.
      const shown = leadingCurrency([expenses, monthIncome], preferredCurrency);
      const sumIn = (list) => list.reduce((sum, e) => (e.currency === shown ? sum + (e.amount || 0) : sum), 0);
      setCurrency(shown);
      setSpent(sumIn(expenses));
      setEarned(sumIn(monthIncome));
      setRecords({ expenses, income: monthIncome });

      const byTime = (a, b) => (a.startTime || '').localeCompare(b.startTime || '');
      setToday([...(todayRes.data.events || [])].sort(byTime));
      setTomorrow([...(tomorrowRes.data.events || [])].sort(byTime));

      setStaleAt(expensesRes.stale ? expensesRes.at : null);
      setLoaded(true);
      setLoadFailed(false);
      loadSteps(incomeRes.data.entries || []);
    } catch (err) {
      // A read that failed is not an empty month. Saying "nothing spent" when
      // the figure could not be fetched is the lie this app has already been
      // caught telling once.
      console.log('Failed to load home:', err.message);
      setLoadFailed(true);
    }
  }, [from, to, todayKey, tomorrowKey, activeId, preferredCurrency, loadSteps]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  // Pulling down asks the server, whatever the cache thinks: it is what you do
  // when the other phone has just added something.
  async function onRefresh() {
    setRefreshing(true);
    dropMemory();
    await load();
    setRefreshing(false);
  }

  const showSkeleton = useDeferredSkeleton(!loaded);
  const sceneHeight = Math.round(width * SCENE_RATIO * 1.75);
  // The lily pad the frog sits on, from the same layout the pond draws it
  // with, so the frog cannot end up beside its pad.
  const perch = useMemo(() => homePondLayout(width, sceneHeight).perch, [width, sceneHeight]);
  const remaining = earned - spent;
  const ratio = earned > 0 ? Math.min(1, spent / earned) : 0;
  // Under the total: whoever is looking, then the others. Empty in a household
  // of one, where the card stays as it was.
  const persons = useMemo(
    () => monthByPerson({ expenses: records.expenses, income: records.income, people, viewerId: user?.id ?? user?._id, currency }),
    [records, people, user, currency]
  );

  return (
    <View style={styles.screen}>
      <PondScene width={width} height={sceneHeight} fadeTo={theme.background}>
        {/* Sitting ON the pad: centred on the perch, with its FEET a little
            past the pad's middle, so a crescent of pad shows in front of it.
            Its feet were at a third of the pad's depth before, which put it on
            the back rim — and the box was aimed at the pad rather than the
            foot line, which lifted it further still. */}
        {perch && (
          <Frog
            size={FROG_SIZE}
            style={{
              position: 'absolute',
              left: perch.cx - FROG_SIZE / 2,
              top: perch.cy - perch.h / 2 + perch.h * 0.62 - FROG_SIZE * FOOT_LINE,
            }}
          />
        )}
      </PondScene>

      <ScrollView
        contentContainerStyle={{ paddingBottom: space.lg }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.textSecondary} />}
      >
        {/* This screen draws its own header, because it has no title to put in
            one — the greeting is the title, and it is too big to sit in a row
            of controls. So the controls take the row and the greeting goes
            under it: which household you are in on the left, and on the right
            the day, your notifications and your settings. */}
        <View style={[styles.topRow, { paddingTop: insets.top + space.md }]}>
          <HouseholdChip onWater />
          <View style={{ flex: 1 }} />
          <NotificationBell color={ON_WATER} />
          <ProfileButton onWater />
        </View>

        <View style={styles.greeting}>
          <Text style={styles.hello} numberOfLines={2}>
            {t(greetingKey(now.getHours()), { name: user?.name || '' })}
          </Text>
          {/* Nothing is said about today until today has been read: "nothing
              planned" over a day that has not loaded yet is a small lie. The
              line keeps its height so the page does not jump when it fills. */}
          <Text style={styles.sub} numberOfLines={1}>
            {!loaded ? ' ' : today.length > 0 ? t('home.planned', { count: today.length }) : t('home.nothingToday')}
          </Text>
        </View>

        <View style={{ height: sceneHeight * 0.3 }} />

        <View style={styles.body}>
          <StaleNotice at={staleAt} />

          {!loaded && loadFailed ? (
            <View style={styles.card}>
              <LoadFailed onRetry={load} />
            </View>
          ) : !loaded ? (
            showSkeleton ? (
              <View style={styles.card}>
                <SkeletonBlock width={160} height={34} radius={10} y={200} />
              </View>
            ) : (
              <View style={styles.card} />
            )
          ) : steps && !(steps.done.income && steps.done.expense) ? (
            <FirstStepsCard
              variant={steps.variant}
              done={steps.done}
              householdName={active?.name}
              waiting={asked.length > 0}
              onStep={openStep}
              onHide={hideSteps}
              already={records.expenses.filter((e) => String(e.owner?._id ?? e.owner) !== String(viewerId)).length}
              onAlready={() => navigation.navigate('Finances')}
            />
          ) : (
            <View style={styles.card}>
              <View style={styles.cardHead}>
                <Text style={styles.label}>{t('home.thisMonth')}</Text>
                <View style={{ flex: 1 }} />
                <Text style={styles.sublabel}>{t('home.daysLeft', { count: daysLeft })}</Text>
              </View>
              <Money value={spent} currency={currency} style={styles.hero} />
              <Text style={styles.sublabel}>
                {t('home.spentOf')} <Text style={styles.strong}>{formatPlain(earned)}</Text>
              </Text>
              <View style={[styles.track, persons.length > 0 && styles.trackSplit]}>
                {persons.length > 0 ? (
                  // Each person's spending as their share of the household's
                  // income, side by side, in their own colour.
                  persons.map((p) =>
                    p.spent > 0 && earned > 0 ? (
                      <View
                        key={p.id}
                        style={[styles.segment, { width: `${Math.min(100, (p.spent / earned) * 100)}%`, backgroundColor: personColor(p.name) }]}
                      />
                    ) : null
                  )
                ) : (
                  <View style={[styles.fill, { width: `${Math.round(ratio * 100)}%` }]} />
                )}
              </View>
              {persons.length > 0 && (
                <View style={styles.persons}>
                  {persons.map((p) => (
                    <View key={p.id} style={styles.person}>
                      <View style={[styles.personDot, { backgroundColor: personColor(p.name) }]} />
                      <Text style={styles.personLine} numberOfLines={1}>
                        <Text style={styles.personName}>{p.isViewer ? t('home.you') : p.name}</Text>
                        {'  '}
                        <Text style={styles.strong}>{formatPlain(p.spent)}</Text>
                        <Text style={styles.sublabel}> {t('home.ofIncome', { amount: formatPlain(p.earned) })}</Text>
                      </Text>
                      <Text style={styles.personLeft} numberOfLines={1}>
                        {t(p.left >= 0 ? 'home.personLeft' : 'home.personOver', { amount: formatPlain(Math.abs(p.left)) })}
                      </Text>
                    </View>
                  ))}
                </View>
              )}
              <Text style={[styles.sublabel, { marginTop: persons.length > 0 ? space.sm + 4 : space.sm }]}>
                {remaining >= 0 ? t('home.remaining') : t('home.over')}{' '}
                <Text style={styles.strong}>{formatPlain(Math.abs(remaining))}</Text>
              </Text>
            </View>
          )}

          {/* A code they entered: waiting, or declined. In place of the rows
              below and never beside them, so that Home stays one screen. */}
          {loaded && asked.length > 0 && <AskedCard line onPress={() => navigation.navigate('Settings', { screen: 'Household' })} />}

          {loaded && !asked.length && steps?.celebrate && (
            <View style={styles.inviteRow}>
              <View style={[styles.inviteMain, { paddingLeft: space.sm }]}>
                <View style={{ width: 56, height: 48 }}>
                  <PondPad pose="cheer" height={48} frogSize={50} radius={12} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.inviteText}>{t('firstSteps.allDone')}</Text>
                  <Text style={styles.sublabel} numberOfLines={1}>{t('firstSteps.allDoneSub')}</Text>
                </View>
              </View>
              <Pressable onPress={hideSteps} hitSlop={8} style={styles.inviteClose} accessibilityRole="button" accessibilityLabel={t('firstSteps.hide')}>
                <Ionicons name="close" size={18} color={theme.textSecondary} />
              </Pressable>
            </View>
          )}

          {/* Income and the first expense are in, so the month card is back:
              what is left of the steps is one quiet row, not a card that
              keeps the figures hidden. */}
          {loaded && !asked.length && steps && !steps.celebrate && steps.variant === 'creator' && steps.done.income && steps.done.expense && !steps.done.invite && (
            <View style={styles.inviteRow}>
              <Pressable onPress={() => openStep('invite')} style={styles.inviteMain} accessibilityRole="button">
                <View style={styles.inviteBadge}>
                  <Ionicons name="people-outline" size={17} color="#DB2777" />
                </View>
                <Text style={styles.inviteText} numberOfLines={2}>{t('firstSteps.inviteOnly')}</Text>
                <Ionicons name="chevron-forward" size={18} color={theme.textSecondary} />
              </Pressable>
              <Pressable onPress={hideSteps} hitSlop={8} style={styles.inviteClose} accessibilityRole="button" accessibilityLabel={t('firstSteps.hide')}>
                <Ionicons name="close" size={18} color={theme.textSecondary} />
              </Pressable>
            </View>
          )}

          {/* An empty day gives its place to the line above: the greeting
              already says that nothing is planned, and Plan is below. */}
          {!(loaded && asked.length > 0 && today.length === 0) && (
            <>
              <View style={styles.sectionHead}>
                <Text style={styles.section}>{t('home.today')}</Text>
                <View style={{ flex: 1 }} />
                <Pressable onPress={() => navigation.navigate('Calendar')} hitSlop={8}>
                  <Text style={styles.link}>{t('nav.calendar')}</Text>
                </Pressable>
              </View>

              {!loaded ? (
                <View style={styles.card}>
                  {showSkeleton ? <SkeletonBlock width="70%" height={14} y={320} /> : <Text style={styles.sublabel}> </Text>}
                </View>
              ) : today.length === 0 ? (
                // The line under the greeting already says the day is empty, so
                // this says what to do about it.
                // The same row as every other empty part, but without its frog:
                // Home's frog is already in the pond above, and one is enough.
                <EmptyState
                  size="row"
                  frog={false}
                  text={t('emptyRow.today')}
                  link={t('emptyRow.addPlan')}
                  onPress={() => navigation.navigate('EventForm', { date: todayKey })}
                />
              ) : (
                <View style={styles.list}>
                  {today.slice(0, 3).map((e, i) => (
                    <View
                      key={e._id}
                      style={[styles.row, { borderLeftColor: personColor(e.owner?.name) }, i > 0 && styles.rowDivided]}
                    >
                      <Text style={styles.time}>{e.startTime || t('agenda.allDayShort')}</Text>
                      <Text style={styles.rowTitle} numberOfLines={1}>
                        {e.title}
                      </Text>
                    </View>
                  ))}
                </View>
              )}
            </>
          )}

          {tomorrow.length > 0 && (
            <View style={styles.tomorrow}>
              <Text style={styles.label}>{t('home.tomorrow')}</Text>
              <Text style={styles.tomorrowText} numberOfLines={1}>
                {tomorrow[0].title}
              </Text>
            </View>
          )}

          {/* Two ways in, as slim pills at the right like on Money: an
              expense, the commonest entry, is the filled one; a plan sits
              beside it, so it no longer has to be found in
              the calendar. Both open in Home's own stack. Reaching into the
              calendar's stack instead made the form the only screen in it when
              the calendar had not been opened yet: no back arrow, and the
              Calendar tab showed the form from then on. */}
          <View style={styles.addRow}>
            <AddButton
              label={t('home.addPlan')}
              icon="calendar"
              accessibilityLabel={t('nav.activityPlan')}
              onPress={() => navigation.navigate('EventForm', { date: todayKey })}
            />
            <AddButton
              label={t('home.addExpenseShort')}
              filled
              accessibilityLabel={t('nav.addExpense')}
              onPress={() => navigation.navigate('ExpenseForm', { date: todayKey, guided: !!steps && !steps.done.expense })}
            />
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

function createStyles(theme) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: theme.background },
    topRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.md },
    greeting: { paddingHorizontal: space.md, paddingTop: space.sm },
    hello: { ...type.title, fontSize: 25, lineHeight: 30, color: ON_WATER, maxWidth: 230, ...ON_WATER_HALO },
    // Held to the same width as the greeting above it, so a long line of
    // plans cannot run under the frog's corner.
    sub: { ...type.secondary, color: ON_WATER, opacity: 0.9, marginTop: 5, maxWidth: 230, ...ON_WATER_HALO },
    body: { paddingHorizontal: space.md, gap: space.md },
    card: {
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
    },
    cardHead: { flexDirection: 'row', alignItems: 'baseline', marginBottom: space.sm + 4 },
    label: { ...type.label, color: theme.textSecondary },
    sublabel: { ...type.secondary, color: theme.textSecondary },
    strong: { ...type.bodyStrong, fontSize: 13, color: theme.text },
    hero: { ...type.amountLarge, fontSize: 40, color: theme.text },
    track: { height: 8, borderRadius: 4, backgroundColor: theme.border, marginTop: space.md - 2, overflow: 'hidden' },
    fill: { height: 8, borderRadius: 4, backgroundColor: theme.primary },
    trackSplit: { flexDirection: 'row', gap: 2 },
    segment: { height: 8 },
    persons: { marginTop: space.md - 2, paddingTop: space.sm + 2, borderTopWidth: 1, borderTopColor: theme.border, gap: space.sm - 1 },
    person: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
    personDot: { width: 8, height: 8, borderRadius: 4 },
    personLine: { flex: 1, ...type.secondary, lineHeight: 20, color: theme.textSecondary },
    personName: { ...type.bodyStrong, fontSize: 13, color: theme.text },
    personLeft: { ...type.secondary, lineHeight: 20, color: theme.textSecondary },
    sectionHead: { flexDirection: 'row', alignItems: 'baseline' },
    section: { ...type.section, color: theme.text },
    link: { ...type.secondary, color: theme.primary },
    list: { backgroundColor: theme.surface, borderRadius: radius.card, borderWidth: 1, borderColor: theme.border },
    row: { flexDirection: 'row', alignItems: 'center', gap: space.sm + 4, padding: space.md - 3, borderLeftWidth: 3 },
    rowDivided: { borderTopWidth: 1, borderTopColor: theme.background },
    time: { ...type.amountSmall, width: 44, color: theme.textSecondary },
    rowTitle: { ...type.bodyStrong, flex: 1, color: theme.text },
    tomorrow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.sm + 2,
      padding: space.md - 4,
      borderRadius: radius.card,
      backgroundColor: theme.border,
    },
    tomorrowText: { ...type.secondary, flex: 1, color: theme.text },
    addRow: { flexDirection: 'row', justifyContent: 'flex-end', gap: space.sm },
    inviteRow: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: theme.surface,
      borderRadius: radius.card,
      borderWidth: 1,
      borderColor: theme.border,
    },
    inviteMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm + 4, minHeight: HIT + 8, paddingLeft: space.md - 2 },
    inviteBadge: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(219,39,119,0.14)' },
    inviteText: { ...type.bodyStrong, fontSize: 14, lineHeight: 19, flex: 1, color: theme.text },
    inviteClose: { width: HIT, height: HIT, alignItems: 'center', justifyContent: 'center' },
  });
}
