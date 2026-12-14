import { memo, useCallback, useMemo, useRef, useState } from 'react';
import { View, Text, Pressable, SectionList, RefreshControl, StyleSheet } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import client from '../api/client';
import { useSettings } from '../context/SettingsContext';
import { useTheme } from '../context/ThemeContext';
import { useNotifications } from '../context/NotificationsContext';
import { useHouseholds } from '../context/HouseholdContext';
import { useCategories } from '../context/CategoriesContext';
import { usePersonColor } from '../context/PersonColorsContext';
import Screen from '../components/Screen';
import LoadFailed from '../components/LoadFailed';
import { SkeletonBlock, useDeferredSkeleton } from '../components/Skeleton';
import { useToast } from '../components/Toast';
import Money from '../components/AmountText';
import CategoryTile from '../components/category/CategoryTile';
import { Initial, savingsGold, tint } from '../components/money/parts';
import { formatDayHeader, formatTime, formatShortDateTime } from '../i18n/dateFormat';
import { groupNotifications, filterRows, sectionRows, notificationTarget, previousAmount, localDayKey } from '../utils/notificationFeed';
import { openNotificationTarget } from '../utils/openNotification';
import { space, radius, type, font, tabular } from '../theme/scale';

// The bell, redesigned: rows in Money's style, one person's burst folded into
// one row, and every row that can be opened opens what it is about.

const FILTERS = ['all', 'money', 'plan', 'lists'];
const LIST_COLOR = '#06B6D4';
const PLAN_COLOR = '#3DBE9B';

function detailsOf(log) {
  const d = log.details || {};
  return log.action === 'update' && d.after ? { ...d, ...d.after } : d;
}

function isPurchaseFlip(log) {
  const d = log.details || {};
  return log.entityType === 'wishlistItem' && log.action === 'update' && d.before && d.after && d.before.purchased !== d.after.purchased;
}

// What one entry says: tile, title, the line under it, and the amount.
function describe(log, { t, theme, gold, categories }) {
  const d = detailsOf(log);
  const kind = isPurchaseFlip(log)
    ? t(`notif.kind.wishlistItem.${d.purchased ? 'bought' : 'unbought'}`)
    : t(`notif.kind.${log.entityType}.${log.action}`);
  const out = { kind, title: '', amount: null, currency: d.currency, prefix: '', color: theme.text };
  switch (log.entityType) {
    case 'expense':
      out.tile = { category: d.category, categories: categories.expense };
      out.title = d.description || d.category || kind;
      out.amount = d.amount;
      out.prefix = '−';
      break;
    case 'income':
      out.tile = { icon: 'arrow-down', color: theme.success };
      out.title = d.description || t('finance.incomeEntry');
      out.amount = d.amount;
      out.prefix = '+';
      out.color = theme.success;
      break;
    case 'savings': {
      const withdrawal = d.direction === 'withdrawal';
      out.tile = { icon: withdrawal ? 'arrow-up' : 'arrow-down', color: withdrawal ? theme.textSecondary : gold };
      out.title = d.description || t(withdrawal ? 'jar.withdrawKind' : 'jar.depositKind');
      out.amount = d.amount;
      out.prefix = withdrawal ? '−' : '+';
      out.color = withdrawal ? theme.textSecondary : gold;
      break;
    }
    case 'event':
      out.tile = d.type ? { category: d.type, categories: categories.event } : { icon: 'calendar-outline', color: PLAN_COLOR };
      out.title = d.title || kind;
      break;
    case 'wishlistItem':
      out.tile = { icon: d.purchased ? 'checkmark-done' : 'list', color: LIST_COLOR };
      out.title = d.title || kind;
      out.folder = log.details?.folder || null;
      break;
    default:
      out.tile = { icon: 'notifications-outline', color: theme.textSecondary };
      out.title = kind;
  }
  if (log.action === 'delete') {
    out.color = theme.textSecondary;
  }
  return out;
}

function whenOf(dateString, language, withDay) {
  const date = new Date(dateString);
  return withDay ? formatShortDateTime(date, language) : formatTime(date);
}

function Tile({ tile, person, personColor, theme, styles, stacked = false }) {
  let inner;
  if (tile.category) {
    inner = <CategoryTile name={tile.category} categories={tile.categories} size={38} />;
  } else {
    inner = (
      <View style={[styles.tile, { backgroundColor: tint(tile.color, 0.16) }]}>
        <Ionicons name={tile.icon} size={18} color={tile.color} />
      </View>
    );
  }
  return (
    <View style={styles.tileWrap}>
      {stacked ? <View style={[styles.stackBehind, { borderColor: theme.surface, backgroundColor: theme.isDark ? '#26312C' : '#E6ECE9' }]} /> : null}
      {inner}
      <View style={styles.badge}>
        <Initial name={person} color={personColor(person)} size={18} ring={theme.surface} />
      </View>
    </View>
  );
}

const NotifRow = memo(function NotifRow({ row, info, sub, openable, unread, first, last, child, onPress, styles, theme, personColor, trailing }) {
  const deleted = row.action === 'delete';
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      style={({ pressed }) => [
        styles.row,
        first && styles.first,
        last && styles.last,
        !first && styles.divided,
        child && styles.child,
        unread && styles.unread,
        pressed && { opacity: 0.6 },
      ]}
    >
      {unread ? <View style={styles.dot} /> : null}
      <Tile tile={info.tile} person={row.userName} personColor={personColor} theme={theme} styles={styles} stacked={row.logs?.length > 1} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[styles.title, deleted && styles.struck]} numberOfLines={1}>
          {info.title}
        </Text>
        <Text style={styles.sub} numberOfLines={1}>
          {sub}
        </Text>
      </View>
      {info.amount != null ? (
        <Money
          value={info.amount}
          currency={info.currency}
          prefix={info.prefix}
          style={[styles.amount, { color: info.color }, deleted && styles.struck]}
          numberOfLines={1}
        />
      ) : null}
      {trailing || (openable ? <Ionicons name="chevron-forward" size={16} color={theme.textSecondary} /> : <View style={{ width: 16 }} />)}
    </Pressable>
  );
});

export default function NotificationsFeedScreen({ navigation }) {
  const { t, language, formatAmount } = useSettings();
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const gold = savingsGold(theme);
  const personColor = usePersonColor();
  const toast = useToast();
  const { notifications, loaded, failed, unreadCount, loadNotifications, markSeen } = useNotifications();
  const { households, activeId, switchTo } = useHouseholds();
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
        findList,
      }),
    [navigation, toast, switchTo, t, households, activeId, findList]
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
        const openable = !!notificationTarget(row);
        return (
          <NotifRow
            row={row}
            info={info}
            sub={parts.join(' · ')}
            openable={openable}
            unread={unread}
            first={first}
            last={last}
            onPress={openable ? () => openRow(row) : null}
            styles={styles}
            theme={theme}
            personColor={personColor}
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
          <NotifRow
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
                  <NotifRow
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
        ListHeaderComponent={chips}
        contentContainerStyle={styles.content}
        initialNumToRender={12}
        windowSize={7}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Ionicons name="notifications-off-outline" size={28} color={theme.textSecondary} />
            <Text style={styles.emptyText}>{t(filter === 'all' ? 'notif.empty' : 'notif.emptyFilter')}</Text>
          </View>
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

    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.sm + 4,
      minHeight: 62,
      paddingVertical: space.sm,
      paddingLeft: space.sm + 6,
      paddingRight: space.sm + 2,
      backgroundColor: theme.surface,
      borderLeftWidth: theme.isDark ? 1 : 0,
      borderRightWidth: theme.isDark ? 1 : 0,
      borderColor: theme.border,
    },
    first: { borderTopLeftRadius: radius.card, borderTopRightRadius: radius.card, borderTopWidth: theme.isDark ? 1 : 0 },
    last: { borderBottomLeftRadius: radius.card, borderBottomRightRadius: radius.card, borderBottomWidth: theme.isDark ? 1 : 0 },
    divided: { borderTopWidth: 1, borderTopColor: theme.isDark ? theme.border : theme.background },
    child: { paddingLeft: space.lg + 10, backgroundColor: theme.isDark ? '#141C19' : '#F6F8F7' },
    unread: { backgroundColor: theme.isDark ? '#17251F' : '#EEF6F2' },
    dot: { position: 'absolute', left: 5, top: '50%', marginTop: -3, width: 6, height: 6, borderRadius: 3, backgroundColor: theme.primary },

    tileWrap: { width: 40, height: 40, justifyContent: 'center' },
    tile: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
    stackBehind: { position: 'absolute', left: 5, top: -4, width: 34, height: 34, borderRadius: 11, borderWidth: 1 },
    badge: { position: 'absolute', right: -5, bottom: -5 },

    title: { ...type.bodyStrong, color: theme.text },
    struck: { textDecorationLine: 'line-through', color: theme.textSecondary },
    sub: { ...type.secondary, fontSize: 12, color: theme.textSecondary, marginTop: 2 },
    amount: { fontFamily: font.display, fontSize: 16, lineHeight: 20, ...tabular, maxWidth: 130 },
    expand: {
      width: 30,
      height: 30,
      borderRadius: 15,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.isDark ? '#26312C' : theme.background,
    },
    empty: { alignItems: 'center', gap: space.sm, paddingVertical: space.xl * 2 },
    emptyText: { ...type.secondary, color: theme.textSecondary, textAlign: 'center' },
  });
}
