import { useCallback, useMemo, useRef, useState } from 'react';
import { View, Text, Pressable, SectionList, RefreshControl, StyleSheet } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import client from '../api/client';
import { useSettings } from '../context/SettingsContext';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { useNotifications } from '../context/NotificationsContext';
import { useHouseholds } from '../context/HouseholdContext';
import { useCategories } from '../context/CategoriesContext';
import { usePersonColor } from '../context/PersonColorsContext';
import Screen from '../components/Screen';
import LoadFailed from '../components/LoadFailed';
import { SkeletonBlock, useDeferredSkeleton } from '../components/Skeleton';
import { useToast } from '../components/Toast';
import { savingsGold } from '../components/money/parts';
import { describe, FeedRow, createFeedStyles } from '../components/feed/FeedRow';
import { formatDayHeader, formatTime, formatShortDateTime } from '../i18n/dateFormat';
import { groupNotifications, filterRows, sectionRows, notificationTarget, previousAmount, localDayKey } from '../utils/notificationFeed';
import { openNotificationTarget } from '../utils/openNotification';
import EmptyState from '../components/EmptyState';
import AddButton from '../components/buttons/AddButton';
import { space, radius, type, font } from '../theme/scale';

// The bell, redesigned: rows in Money's style, one person's burst folded into
// one row, and every row that can be opened opens what it is about.

const FILTERS = ['all', 'money', 'plan', 'lists'];

function whenOf(dateString, language, withDay) {
  const date = new Date(dateString);
  return withDay ? formatShortDateTime(date, language) : formatTime(date);
}

export default function NotificationsFeedScreen({ navigation }) {
  const { t, language, formatAmount } = useSettings();
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const gold = savingsGold(theme);
  const personColor = usePersonColor();
  const toast = useToast();
  const { notifications, loaded, failed, unreadCount, loadNotifications, markSeen } = useNotifications();
  const { user } = useAuth();
  const { households, activeId, switchTo, refresh } = useHouseholds();
  const { expenseCategories, eventCategories, wishlistCategories, todoCategories } = useCategories();
  const [filter, setFilter] = useState('all');
  const [open, setOpen] = useState(() => new Set());
  const [refreshing, setRefreshing] = useState(false);
  const showSkeleton = useDeferredSkeleton(!loaded && !failed);

  // What was new when the screen opened stays marked new while it is looked
  // at. Opening marks everything seen, and a list read a moment after that
  // would come back with nothing new; the badge's count from just before is
  // what says how many of the newest entries were unread.
  const unreadRef = useRef(unreadCount);
  unreadRef.current = unreadCount;
  const [newCount, setNewCount] = useState(0);
  useFocusEffect(
    useCallback(() => {
      setNewCount(unreadRef.current);
      loadNotifications();
      markSeen();
    }, [loadNotifications, markSeen])
  );

  const categories = useMemo(() => ({ expense: expenseCategories, event: eventCategories }), [expenseCategories, eventCategories]);
  const ctx = useMemo(() => ({ t, theme, gold, categories }), [t, theme, gold, categories]);

  const sections = useMemo(() => {
    const logs = notifications.map((n, i) => (i < newCount && n.read ? { ...n, read: false } : n));
    return sectionRows(filterRows(groupNotifications(logs), filter));
  }, [notifications, newCount, filter]);

  const findList = useCallback(
    (categoryId) => {
      const all = [...wishlistCategories, ...todoCategories];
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

  const openRow = useCallback(
    (source) =>
      openNotificationTarget(notificationTarget(source), {
        get: (path) => client.get(path),
        navigate: (...args) => navigation.navigate(...args),
        toast: (message, kind) => (kind === 'ok' ? toast.success(message) : toast.error(message)),
        switchTo,
        t,
        households,
        activeId,
        viewerId: user?.id,
        refreshHouseholds: refresh,
        findList,
      }),
    [navigation, toast, switchTo, refresh, user, t, households, activeId, findList]
  );

  const toggle = useCallback((key) => {
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  async function onRefresh() {
    setRefreshing(true);
    await loadNotifications();
    setRefreshing(false);
  }

  const renderItem = useCallback(
    ({ item: row, index, section }) => {
      const first = index === 0;
      const last = index === section.data.length - 1;
      const withDay = section.key === 'new' && localDayKey(row.createdAt) !== localDayKey(new Date());
      const when = whenOf(row.createdAt, language, withDay);
      const unread = !row.read;

      if (row.logs.length === 1) {
        const log = row.logs[0];
        const info = describe(log, ctx);
        const was = previousAmount(log);
        const parts = [info.kind];
        if (was != null) parts.push(t('notif.was', { amount: formatAmount(was, info.currency) }));
        if (info.folder && log.action === 'create') parts.push(info.folder);
        parts.push(when);
        // A request to come in that still waits (the server knows): the only
        // news of a member with something to do about it.
        const asks = log.waiting === true;
        const openable = log.entityType === 'member' ? asks : !!notificationTarget(row);
        return (
          <FeedRow
            row={row}
            info={info}
            sub={parts.filter(Boolean).join(' · ')}
            openable={openable}
            unread={unread}
            first={first}
            last={last}
            onPress={openable ? () => openRow(row) : null}
            styles={styles}
            theme={theme}
            personColor={personColor}
            trailing={asks ? <AddButton label={t('notif.look')} icon={null} onPress={() => openRow(row)} /> : null}
          />
        );
      }

      // A burst: one row with the count and the sum, opening into its entries.
      const infos = row.logs.map((l) => describe(l, ctx));
      const head = infos[0];
      const currencies = new Set(infos.map((i) => i.currency));
      const sum = head.amount != null && currencies.size === 1 ? infos.reduce((s, i) => s + Number(i.amount || 0), 0) : null;
      const label = t(`notif.group.${row.entityType}`, { count: row.logs.length });
      const title = row.entityType === 'wishlistItem' && head.folder ? `${head.folder} · ${label}` : `${row.userName} · ${label}`;
      const expanded = open.has(row.key);
      const groupInfo = { ...head, title, amount: sum };
      return (
        <View>
          <FeedRow
            row={row}
            info={groupInfo}
            sub={[infos.map((i) => i.title).join(', '), when].join(' · ')}
            unread={unread}
            first={first}
            last={last && !expanded}
            onPress={() => toggle(row.key)}
            styles={styles}
            theme={theme}
            personColor={personColor}
            trailing={
              <View style={styles.expand} accessibilityLabel={t(expanded ? 'notif.collapse' : 'notif.expand')}>
                <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={16} color={theme.text} />
              </View>
            }
          />
          {expanded
            ? row.logs.map((log, i) => {
                const single = { ...row, key: log._id, logs: [log], read: log.read, createdAt: log.createdAt };
                return (
                  <FeedRow
                    key={log._id}
                    row={single}
                    info={infos[i]}
                    sub={[infos[i].kind, whenOf(log.createdAt, language, false)].join(' · ')}
                    openable
                    child
                    last={last && i === row.logs.length - 1}
                    onPress={() => openRow(single)}
                    styles={styles}
                    theme={theme}
                    personColor={personColor}
                  />
                );
              })
            : null}
        </View>
      );
    },
    [ctx, language, t, formatAmount, open, openRow, toggle, styles, theme, personColor]
  );

  const renderSectionHeader = useCallback(
    ({ section }) => (
      <View style={styles.sectionHead}>
        <Text style={styles.sectionLabel}>
          {section.key === 'new' ? `${t('notif.new')} · ${section.data.reduce((n, r) => n + r.logs.length, 0)}` : formatDayHeader(section.key, language)}
        </Text>
      </View>
    ),
    [styles, t, language]
  );

  const chips = (
    <View style={styles.chipRow}>
      {FILTERS.map((f) => {
        const on = f === filter;
        return (
          <Pressable
            key={f}
            onPress={() => setFilter(f)}
            style={[styles.chip, on && styles.chipOn]}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
          >
            <Text style={[styles.chipText, on && styles.chipTextOn]}>{t(`notif.filter.${f}`)}</Text>
          </Pressable>
        );
      })}
    </View>
  );

  let body;
  if (!loaded && failed) {
    body = <LoadFailed onRetry={loadNotifications} />;
  } else if (!loaded) {
    body = showSkeleton ? (
      <View style={{ padding: space.md, gap: 10 }}>
        {[0, 1, 2, 3, 4].map((i) => (
          <SkeletonBlock key={i} y={i * 70} height={60} radius={radius.card} />
        ))}
      </View>
    ) : null;
  } else {
    body = (
      <SectionList
        sections={sections}
        keyExtractor={(row) => row.key}
        renderItem={renderItem}
        renderSectionHeader={renderSectionHeader}
        stickySectionHeadersEnabled={false}
        ListHeaderComponent={notifications.length > 0 ? chips : null}
        contentContainerStyle={styles.content}
        initialNumToRender={12}
        windowSize={7}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        ListEmptyComponent={
          filter === 'all' ? (
            <EmptyState pose="sleep" title={t('emptyT.notif')} text={t('empty.notif')} />
          ) : (
            <EmptyState size="compact" title={t('notif.emptyFilter')} text={t('empty.filterSub')} />
          )
        }
      />
    );
  }

  return (
    <Screen title={t('nav.notifications')} showBell={false} showPrivacyToggle>
      {body}
    </Screen>
  );
}

function createStyles(theme) {
  return StyleSheet.create({
    ...createFeedStyles(theme),
    expand: {
      width: 30,
      height: 30,
      borderRadius: 15,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.isDark ? '#26312C' : theme.background,
    },
    content: { paddingHorizontal: space.md, paddingBottom: space.xl },
    chipRow: { flexDirection: 'row', gap: 6, paddingTop: space.xs, paddingBottom: space.xs },
    chip: {
      height: 38,
      paddingHorizontal: space.sm + 4,
      borderRadius: 19,
      borderWidth: 1.5,
      borderColor: theme.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    chipOn: { borderColor: theme.primary, backgroundColor: theme.primaryLight },
    chipText: { fontFamily: font.body, fontSize: 13, color: theme.textSecondary },
    chipTextOn: { fontFamily: font.bodySemiBold, color: theme.primary },
    sectionHead: { paddingTop: space.md - 2, paddingBottom: 6, paddingHorizontal: 2 },
    sectionLabel: { ...type.label, color: theme.textSecondary },

    empty: { alignItems: 'center', gap: space.sm, paddingVertical: space.xl * 2 },
    emptyText: { ...type.secondary, color: theme.textSecondary, textAlign: 'center' },
  });
}
