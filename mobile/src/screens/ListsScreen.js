import { useCallback, useMemo, useState } from 'react';
import { View, Text, Pressable, ScrollView, StyleSheet, Animated } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSettings } from '../context/SettingsContext';
import { useCategories } from '../context/CategoriesContext';
import { useWishlistItems } from '../context/WishlistItemsContext';
import { useTheme } from '../context/ThemeContext';
import { useOnQueueFlushed } from '../context/OfflineQueueContext';
import { ON_WATER, waterVeil, WATER_LABEL } from '../components/pond/onWater';
import { space, radius, type, font, tabular, HIT } from '../theme/scale';
import Screen from '../components/Screen';
import StaleNotice from '../components/StaleNotice';
import { SkeletonBlock, useDeferredSkeleton } from '../components/Skeleton';
import Money from '../components/AmountText';
import { useToast, useToastLift } from '../components/Toast';
import { Glyph } from '../components/category/CategoryTile';
import ListRow from '../components/lists/ListRow';
import SoonList from '../components/lists/SoonList';
import QuickAddBar from '../components/lists/QuickAddBar';
import TargetSheet from '../components/lists/TargetSheet';
import NewListSheet from '../components/lists/NewListSheet';
import useDragReorder from '../components/lists/useDragReorder';
import { useHouseholds } from '../context/HouseholdContext';
import useLastTarget from '../utils/useLastTarget';
import useKeyboardHeight from '../utils/useKeyboardHeight';
import { listSummary, homeGroups, soonTasks, sumOf, pickTarget, resolveTarget, targetOf } from '../utils/listModel';

// The Lists tab in the redesign: every list as one row that says what is in
// it, "Uskoro" on top of To-Do, and — from the next step on — a bar at the
// bottom that adds to any list without opening it. Subfolders are shown as
// sections once a list is opened (ListScreen); here they only count.

export default function ListsScreen({ navigation }) {
  const { t, currency: homeCurrency } = useSettings();
  const { theme } = useTheme();
  const toast = useToast();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { wishlistCategories, todoCategories, refresh: refreshCategories, reorderCategories } = useCategories();
  const { items, loaded, refresh: refreshItems, togglePurchased, staleAt } = useWishlistItems();
  const [scope, setScope] = useState('wishlist');
  const [showFinished, setShowFinished] = useState(false);
  const [pickingTarget, setPickingTarget] = useState(false);
  const [creating, setCreating] = useState(false);
  const { activeId } = useHouseholds();
  const [savedTarget, setSavedTarget] = useLastTarget(activeId, scope);
  // The toast rises above the bar, so "Dodato u …" never covers what you
  // type. Its usual place assumes the old, lower tab bar; the pond's wave adds
  // about fifty points to that. With the keyboard up the tab bar is hidden and
  // the usual place already clears the bar.
  const keyboardUp = useKeyboardHeight() > 0;
  useToastLift(keyboardUp ? 14 : 120);

  useFocusEffect(
    useCallback(() => {
      refreshItems();
    }, [refreshItems]),
  );
  useOnQueueFlushed(() => {
    refreshItems();
    refreshCategories();
  });

  const categories = scope === 'wishlist' ? wishlistCategories : todoCategories;
  const lists = useMemo(() => categories.filter((c) => !c.parent).sort((a, b) => (a.order ?? 0) - (b.order ?? 0)), [categories]);
  const { active, finished } = useMemo(() => homeGroups(lists, categories, items), [lists, categories, items]);

  // Only the lists still in use can be carried; the finished ones follow them
  // in the order they already had, so every list keeps an order of its own.
  const drag = useDragReorder({
    ids: active.map((l) => l._id),
    onDrop: (ids) =>
      reorderCategories(scope, [...ids, ...finished.map((l) => l._id)]).catch((err) => {
        if (!err?.queued) toast.error(t('toast.saveFailed'));
        throw err;
      }),
  });
  const summaries = useMemo(() => {
    const out = {};
    for (const list of lists) out[list._id] = listSummary(list, categories, items, { preferred: homeCurrency });
    return out;
  }, [lists, categories, items, homeCurrency]);

  const now = new Date();
  const soon = scope === 'todo' ? soonTasks(todoCategories, items, now) : [];
  const ids = new Set(categories.map((c) => String(c._id)));
  const openHere = items.filter((i) => !i.purchased && ids.has(String(i.category)));
  const total = scope === 'wishlist' ? sumOf(openHere, homeCurrency) : null;
  const dueToday = soon.filter((s) => s.urgent).length;

  const showSkeleton = useDeferredSkeleton(!loaded && lists.length === 0);
  const target = pickTarget(categories, active.length ? active : lists, savedTarget);

  function openTarget(where) {
    const resolved = resolveTarget(categories, where);
    if (resolved) navigation.navigate('WishlistFolder', { folder: resolved.list, sectionId: resolved.section?._id ?? null });
  }

  function newList() {
    setCreating(true);
  }

  // A new list becomes where the bar adds, and opens.
  function created(list) {
    if (!list?._id || String(list._id).startsWith('temp-')) return;
    setSavedTarget(targetOf(list));
    openList(list);
  }

  function openList(list) {
    navigation.navigate('WishlistFolder', { folder: list });
  }

  function toggle(item) {
    togglePurchased(item).catch(() => toast.error(t('toast.saveFailed')));
  }

  function rowsOf(group, { draggable = false } = {}) {
    return group.map((list, i) => {
      const row = (
        <ListRow
          list={list}
          lists={lists}
          summary={summaries[list._id]}
          scope={scope}
          last={i === group.length - 1}
          onPress={() => openList(list)}
          onLongPress={draggable ? () => drag.pickUp(list._id) : undefined}
          onPressOut={draggable ? drag.letGo : undefined}
        />
      );
      if (!draggable) return <View key={list._id}>{row}</View>;
      const { style, ...handlers } = drag.rowProps(list._id);
      return (
        <Animated.View key={list._id} {...handlers} style={[style, drag.activeId === list._id && styles.lifted]}>
          {row}
        </Animated.View>
      );
    });
  }

  return (
    <Screen title={t('nav.wishlist')} showBack={false} horizon>
      <View style={{ flex: 1 }}>
        <StaleNotice at={staleAt} />
        <View style={styles.switchRow}>
          <View style={styles.track}>
            {[
              { key: 'wishlist', label: t('wishlist.segmentWishlist') },
              { key: 'todo', label: t('wishlist.segmentTodo') },
            ].map((seg) => {
              const on = scope === seg.key;
              return (
                <Pressable
                  key={seg.key}
                  onPress={() => {
                    setScope(seg.key);
                    setShowFinished(false);
                  }}
                  hitSlop={{ top: 3, bottom: 3 }}
                  style={[styles.segment, on && styles.segmentActive]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                >
                  <Text style={[styles.segmentText, on && styles.segmentTextActive]}>{seg.label}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={{ flex: 1 }} {...drag.boxProps}>
          <ScrollView {...drag.scrollProps} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            {lists.length > 0 && (
              <View style={styles.summary}>
                {scope === 'wishlist' ? (
                  <Text style={styles.summaryText}>
                    <Text style={styles.summaryCount}>{openHere.length}</Text>
                    {` ${t('lists.thingsWaiting', { count: openHere.length })}`}
                    {total && (
                      <>
                        {' · '}
                        <Money value={total.amount} currency={total.currency} prefix="≈ " style={styles.summaryText} />
                      </>
                    )}
                  </Text>
                ) : (
                  <Text style={styles.summaryText}>
                    <Text style={styles.summaryCount}>{openHere.length}</Text>
                    {` ${t('lists.tasksWord', { count: openHere.length })}`}
                    {dueToday > 0 && <Text style={{ color: theme.danger }}>{` · ${t('lists.summaryToday', { count: dueToday })}`}</Text>}
                  </Text>
                )}
              </View>
            )}

            {scope === 'todo' && <SoonList tasks={soon} now={now} onToggle={toggle} onPress={(item) => openListOf(item)} />}
            {scope === 'todo' && soon.length > 0 && active.length > 0 && (
              <View style={styles.groupHead}>
                <Text style={styles.groupHeading}>{t('lists.listsHeading')}</Text>
                <Text style={styles.groupCount}>{active.length}</Text>
              </View>
            )}

            {showSkeleton ? (
              <View style={styles.card}>
                {[0, 1, 2, 3].map((i) => (
                  <View key={i} style={styles.skeletonRow}>
                    <SkeletonBlock width={42} height={42} radius={21} y={i * 70} />
                    <View style={{ flex: 1, gap: 8 }}>
                      <SkeletonBlock width={120} height={14} y={i * 70 + 1} />
                      <SkeletonBlock width={190} height={11} y={i * 70 + 2} />
                    </View>
                  </View>
                ))}
              </View>
            ) : lists.length === 0 && loaded ? (
              <Text style={styles.empty}>{t(scope === 'todo' ? 'lists.noTodoLists' : 'lists.noLists')}</Text>
            ) : active.length > 0 ? (
              <View style={[styles.card, drag.activeId && { overflow: 'visible' }]}>{rowsOf(active, { draggable: true })}</View>
            ) : null}

            <View style={styles.footRow}>
              <Pressable
                style={({ pressed }) => [styles.newList, pressed && { opacity: 0.7 }]}
                onPress={newList}
                accessibilityRole="button"
              >
                <Glyph name="plus" size={18} color={theme.primary} strokeWidth={2.2} />
                <Text style={styles.newListText}>{t('lists.newList')}</Text>
              </Pressable>
              {finished.length > 0 && (
                <Pressable
                  style={({ pressed }) => [styles.finished, pressed && { opacity: 0.7 }]}
                  onPress={() => setShowFinished((v) => !v)}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: showFinished }}
                >
                  <Text style={styles.finishedText}>{t('lists.finished', { count: finished.length })}</Text>
                  <Glyph name={showFinished ? 'down' : 'chev'} size={15} color={theme.textSecondary} strokeWidth={2.2} />
                </Pressable>
              )}
            </View>
            {showFinished && finished.length > 0 && <View style={[styles.card, { marginTop: 10 }]}>{rowsOf(finished)}</View>}
          </ScrollView>
        </View>
        <QuickAddBar scope={scope} target={target} onPickTarget={() => setPickingTarget(true)} onOpen={openTarget} onNewList={newList} />
      </View>
      <TargetSheet
        visible={pickingTarget}
        scope={scope}
        value={target}
        onPick={setSavedTarget}
        onNewList={newList}
        onClose={() => setPickingTarget(false)}
      />
      <NewListSheet visible={creating} scope={scope} onDone={created} onClose={() => setCreating(false)} />
    </Screen>
  );

  function openListOf(item) {
    const category = todoCategories.find((c) => String(c._id) === String(item.category));
    if (!category) return;
    const list = category.parent ? todoCategories.find((c) => String(c._id) === String(category.parent)) : category;
    if (list) openList(list);
  }
}

function createStyles(theme) {
  const quiet = theme.isDark ? '#6F8078' : '#8D948E';
  return StyleSheet.create({
    switchRow: { paddingHorizontal: space.md, paddingTop: space.sm, paddingBottom: space.sm },
    track: {
      flexDirection: 'row',
      borderRadius: radius.control + 4,
      padding: 4,
      backgroundColor: waterVeil(theme.isDark),
      borderWidth: 1,
      borderColor: 'rgba(244, 242, 236, 0.18)',
    },
    segment: { flex: 1, height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: radius.control },
    segmentActive: theme.isDark
      ? { backgroundColor: 'rgba(61, 190, 155, 0.18)', borderWidth: 1.5, borderColor: theme.primary }
      : { backgroundColor: ON_WATER },
    segmentText: { ...type.bodyStrong, fontSize: 14, ...WATER_LABEL },
    segmentTextActive: { color: theme.isDark ? theme.primary : '#07382F', textShadowRadius: 0, textShadowColor: 'transparent' },

    content: { paddingHorizontal: space.md, paddingTop: 6, paddingBottom: space.lg },
    summary: { paddingHorizontal: 4, paddingTop: 6, paddingBottom: 10 },
    summaryText: { fontFamily: font.body, fontSize: 13, color: theme.textSecondary, ...tabular },
    summaryCount: { fontFamily: font.display, fontSize: 15, color: theme.text },
    groupHead: { flexDirection: 'row', alignItems: 'baseline', gap: 8, paddingHorizontal: 4, paddingBottom: 8 },
    groupHeading: { fontFamily: font.display, fontSize: 15, color: theme.text },
    groupCount: { fontFamily: font.body, fontSize: 13, color: theme.textSecondary },
    card: { backgroundColor: theme.surface, borderRadius: 18, overflow: 'hidden' },
    // The row in hand gets the card's own colour and corners, so the rows it
    // passes over do not show through it.
    lifted: {
      backgroundColor: theme.surface,
      borderRadius: 14,
      shadowColor: '#000',
      shadowOpacity: 0.25,
      shadowRadius: 10,
      shadowOffset: { width: 0, height: 4 },
    },
    skeletonRow: { flexDirection: 'row', alignItems: 'center', gap: 12, height: 70, paddingHorizontal: 12 },
    empty: { ...type.body, color: theme.textSecondary, textAlign: 'center', paddingVertical: space.xl, paddingHorizontal: space.lg },
    footRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
    newList: {
      flex: 1,
      minHeight: HIT,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 14,
      borderRadius: 14,
      borderWidth: 1.5,
      borderStyle: 'dashed',
      borderColor: theme.isDark ? theme.border : '#CFCBC0',
    },
    newListText: { fontFamily: font.bodySemiBold, fontSize: 14, color: theme.primary },
    finished: {
      minHeight: HIT,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 14,
      borderRadius: 14,
      backgroundColor: theme.isDark ? 'rgba(237,242,239,0.06)' : 'rgba(20,32,28,0.05)',
    },
    finishedText: { fontFamily: font.body, fontSize: 13.5, color: quiet },
  });
}
