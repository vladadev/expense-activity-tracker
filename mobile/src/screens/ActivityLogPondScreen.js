import { useCallback, useMemo, useState } from 'react';
import { View, Text, SectionList, RefreshControl, StyleSheet } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import client from '../api/client';
import { cachedGet } from '../api/cachedGet';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import { useTheme } from '../context/ThemeContext';
import { useHouseholds } from '../context/HouseholdContext';
import { useCategories } from '../context/CategoriesContext';
import { usePersonColor } from '../context/PersonColorsContext';
import Screen from '../components/Screen';
import LoadFailed from '../components/LoadFailed';
import StaleNotice from '../components/StaleNotice';
import { SkeletonBlock, useDeferredSkeleton } from '../components/Skeleton';
import { useToast } from '../components/Toast';
import { savingsGold } from '../components/money/parts';
import { describe, FeedRow, createFeedStyles } from '../components/feed/FeedRow';
import FilterTiles from '../components/feed/FilterTiles';
import { formatDayHeader, formatTime } from '../i18n/dateFormat';
import { ACTIVITY_FILTERS, filterActivity, countActivity, daySections, isOpenable } from '../utils/activityFeed';
import { localDayKey, notificationTarget, previousAmount } from '../utils/notificationFeed';
import { openNotificationTarget } from '../utils/openNotification';
import EmptyState from '../components/EmptyState';
import { space, radius, type } from '../theme/scale';

// Everything done in the household, newest first, in the bell's row style.
// The tiles on top filter it and say how much each kind holds; a tap on a
// record that still exists opens it where it lives.

const LOOK = {
  all: { icon: 'layers-outline', color: '#0E7C66' },
  money: { icon: 'wallet-outline', color: '#B45309' },
  plan: { icon: 'calendar-outline', color: '#4F46E5' },
  lists: { icon: 'list-outline', color: '#0E7490' },
  account: { icon: 'person-outline', color: '#475569' },
};

export default function ActivityLogPondScreen({ navigation }) {
  const { user } = useAuth();
  const { t, language, formatAmount } = useSettings();
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const gold = savingsGold(theme);
  const personColor = usePersonColor();
  const toast = useToast();
  const { households, activeId, switchTo } = useHouseholds();
  const { expenseCategories, eventCategories, wishlistCategories, todoCategories } = useCategories();

  const [logs, setLogs] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [staleAt, setStaleAt] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState('all');
  const showSkeleton = useDeferredSkeleton(!loaded && !failed);

  const load = useCallback(async () => {
    try {
      const res = await cachedGet('/audit-log', { params: { limit: 200, members: 1 } });
      setLogs(Array.isArray(res.data.logs) ? res.data.logs : []);
      setStaleAt(res.stale ? res.at : null);
      setLoaded(true);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load, activeId])
  );

  async function onRefresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  // A renamed category is logged without its scope; the categories already
  // loaded can still say where it belongs.
  const scopeOf = useMemo(() => {
    const byId = new Map();
    for (const [list, scope] of [
      [expenseCategories, 'expense'],
      [eventCategories, 'event'],
      [wishlistCategories, 'wishlist'],
      [todoCategories, 'todo'],
    ]) {
      for (const c of list || []) byId.set(String(c._id), scope);
    }
    return (id) => byId.get(String(id)) || null;
  }, [expenseCategories, eventCategories, wishlistCategories, todoCategories]);

  const categories = useMemo(() => ({ expense: expenseCategories, event: eventCategories }), [expenseCategories, eventCategories]);
  const ctx = useMemo(() => ({ t, theme, gold, categories, scopeOf }), [t, theme, gold, categories, scopeOf]);

  const counts = useMemo(() => countActivity(logs, scopeOf), [logs, scopeOf]);
  const sections = useMemo(() => daySections(filterActivity(logs, filter, scopeOf)), [logs, filter, scopeOf]);
  const tiles = useMemo(() => ACTIVITY_FILTERS.map((key) => ({ key, label: t(`activity.filter.${key}`), ...LOOK[key] })), [t]);

  const findList = useCallback(
    (categoryId) => {
      const all = [...(wishlistCategories || []), ...(todoCategories || [])];
      const c = all.find((x) => String(x._id) === String(categoryId));
      if (!c) return null;
      if (c.parent) {
        const parent = all.find((x) => String(x._id) === String(c.parent));
        return parent ? { list: parent, sectionId: c._id } : null;
      }
      return { list: c, sectionId: null };
    },
    [wishlistCategories, todoCategories]
  );

  const open = useCallback(
    (log) =>
      openNotificationTarget(notificationTarget({ logs: [log], action: log.action, entityType: log.entityType }), {
        get: (path) => client.get(path),
        navigate: (...args) => navigation.navigate(...args),
        toast: (message, kind) => (kind === 'ok' ? toast.success(message) : toast.error(message)),
        switchTo,
        t,
        households,
        activeId,
        findList,
      }),
    [navigation, toast, switchTo, t, households, activeId, findList]
  );

  const renderItem = useCallback(
    ({ item: log, index, section }) => {
      const info = describe(log, ctx);
      const was = previousAmount(log);
      const me = user && String(log.user?._id || log.user) === String(user.id);
      const parts = [info.kind];
      if (was != null) parts.push(t('notif.was', { amount: formatAmount(was, info.currency) }));
      if (info.was) parts.push(t('notif.was', { amount: info.was }));
      if (info.folder && log.action === 'create') parts.push(info.folder);
      // News of a member already says who decided it.
      if (log.entityType !== 'member') parts.push(me ? t('settings.you') : log.userName);
      parts.push(formatTime(new Date(log.createdAt)));
      const openable = isOpenable(log);
      return (
        <FeedRow
          row={{ ...log, logs: [log] }}
          info={info}
          sub={parts.filter(Boolean).join(' · ')}
          openable={openable}
          first={index === 0}
          last={index === section.data.length - 1}
          onPress={openable ? () => open(log) : null}
          styles={styles}
          theme={theme}
          personColor={personColor}
        />
      );
    },
    [ctx, t, formatAmount, user, open, styles, theme, personColor]
  );

  const renderSectionHeader = useCallback(
    ({ section }) => {
      const today = localDayKey(new Date());
      const yesterday = localDayKey(new Date(Date.now() - 86400000));
      const label = section.key === today ? t('agenda.today') : section.key === yesterday ? t('agenda.yesterday') : formatDayHeader(section.key, language);
      return (
        <View style={styles.sectionHead}>
          <Text style={styles.sectionLabel}>{label}</Text>
        </View>
      );
    },
    [styles, t, language]
  );

  let body;
  if (!loaded && failed) {
    body = <LoadFailed onRetry={load} />;
  } else if (!loaded) {
    body = showSkeleton ? (
      <View style={{ padding: space.md, gap: 10 }}>
        <SkeletonBlock y={0} height={82} radius={radius.card} />
        {[1, 2, 3, 4].map((i) => (
          <SkeletonBlock key={i} y={i * 70} height={60} radius={radius.card} />
        ))}
      </View>
    ) : null;
  } else {
    body = (
      <SectionList
        sections={sections}
        keyExtractor={(log) => log._id}
        renderItem={renderItem}
        renderSectionHeader={renderSectionHeader}
        stickySectionHeadersEnabled={false}
        ListHeaderComponent={
          <View>
            {/* Five tiles of zeros say nothing; with no history yet there is nothing to filter. */}
            {logs.length > 0 && <FilterTiles filters={tiles} counts={counts} value={filter} onChange={setFilter} />}
            <StaleNotice at={staleAt} />
          </View>
        }
        ListFooterComponent={filter !== 'account' && counts.account > 0 && sections.length ? <Text style={styles.foot}>{t('activity.accountHint')}</Text> : null}
        contentContainerStyle={styles.content}
        initialNumToRender={14}
        windowSize={7}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        ListEmptyComponent={
          <EmptyState
            size="compact"
            title={t(filter === 'all' ? 'emptyT.activity' : 'activity.emptyFilter')}
            text={t(filter === 'all' ? 'empty.activity' : 'empty.filterSub')}
          />
        }
      />
    );
  }

  return (
    <Screen title={t('nav.activityHistory')} showBack>
      {body}
    </Screen>
  );
}

function createStyles(theme) {
  return StyleSheet.create({
    ...createFeedStyles(theme),
    content: { paddingHorizontal: space.md, paddingBottom: space.xl },
    sectionHead: { paddingTop: space.md - 2, paddingBottom: 6, paddingHorizontal: 2 },
    sectionLabel: { ...type.label, color: theme.textSecondary },
    foot: { ...type.secondary, fontSize: 12, color: theme.textSecondary, textAlign: 'center', paddingTop: space.md },
    empty: { alignItems: 'center', gap: space.sm, paddingVertical: space.xl * 2 },
    emptyText: { ...type.secondary, color: theme.textSecondary, textAlign: 'center' },
  });
}
