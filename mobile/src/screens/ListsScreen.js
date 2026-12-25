import { useCallback, useMemo, useRef, useState } from 'react';
import { View, Text, Pressable, ScrollView, StyleSheet, Animated } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSettings } from '../context/SettingsContext';
import { useCategories } from '../context/CategoriesContext';
import { useWishlistItems } from '../context/WishlistItemsContext';
import { useTheme } from '../context/ThemeContext';
import { useOnQueueFlushed } from '../context/OfflineQueueContext';
import { ON_WATER, waterVeil, WATER_LABEL } from '../components/pond/onWater';
import { space, radius, type, font, tabular } from '../theme/scale';
import Screen from '../components/Screen';
import StaleNotice from '../components/StaleNotice';
import { SkeletonBlock, useDeferredSkeleton } from '../components/Skeleton';
import Money from '../components/AmountText';
import { useToast, useToastLift } from '../components/Toast';
import { Glyph } from '../components/category/CategoryTile';
import { tint } from '../components/money/parts';
import AddButton from '../components/buttons/AddButton';
import ListRow from '../components/lists/ListRow';
import SoonList from '../components/lists/SoonList';
import QuickAddBar from '../components/lists/QuickAddBar';
import TargetSheet from '../components/lists/TargetSheet';
import NewListSheet from '../components/lists/NewListSheet';
import EmptyState from '../components/EmptyState';
import useDragReorder from '../components/lists/useDragReorder';
import { useHouseholds } from '../context/HouseholdContext';
import useLastTarget from '../utils/useLastTarget';
import useKeyboardHeight from '../utils/useKeyboardHeight';
import { listSummary, homeGroups, soonTasks, sumOf, pickTarget, resolveTarget, targetOf } from '../utils/listModel';
import { saveRefused } from '../utils/refused';

// The Lists tab in the redesign: every list as one row that says what is in
// it, "Uskoro" on top of To-Do, and — from the next step on — a bar at the
// bottom that adds to any list without opening it. Subfolders are shown as
// sections once a list is opened (ListScreen); here they only count.

export default function ListsScreen({ navigation }) {
  const { t, currency: homeCurrency } = useSettings();
  const { theme } = useTheme();
  const toast = useToast();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { wishlistCategories, todoCategories, refresh: refreshCategories, reorderCategories, addCategory } = useCategories();
  const { items, loaded, refresh: refreshItems, togglePurchased, addItem, staleAt } = useWishlistItems();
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

  // What was typed in the bar before any list existed, to go into the list
  // being made for it.
  const waiting = useRef(null);
  function newList(pending) {
    waiting.current = pending && pending.payload ? pending : null;
    setCreating(true);
  }

  // One tap on an empty Lists tab makes a ready list and opens it. The names
  // are written in the language of the moment and stay as typed after, like
  // any list name.
  const STARTERS = {
    wishlist: [
      { key: 'lists.starterGroceries', icon: 'cart', color: '#10B981' },
      { key: 'lists.starterHome', icon: 'home', color: '#F59E0B' },
      { key: 'lists.starterGifts', icon: 'gift', color: '#DB2777' },
    ],
    todo: [
      { key: 'lists.starterChores', icon: 'home', color: '#10B981' },
      { key: 'lists.starterErrands', icon: 'car', color: '#3B82F6' },
    ],
  };
  const [starting, setStarting] = useState(false);
  async function startList(s) {
    if (starting) return;
    setStarting(true);
    try {
      const list = await addCategory(scope, t(s.key), null, { icon: s.icon, color: s.color });
      created(list);
    } catch (err) {
      if (!err?.queued) toast.error(t('toast.saveFailed'));
    } finally {
      setStarting(false);
    }
  }

  // A new list becomes where the bar adds, and opens.
  function created(list) {
    if (!list?._id || String(list._id).startsWith('temp-')) return;
    const pending = waiting.current;
    waiting.current = null;
    if (pending) {
      pending.done();
      addItem({ ...pending.payload, category: list._id }).catch((err) => {
        if (!err?.queued) toast.error(saveRefused(err, t));
      });
    }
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
              <EmptyState pose="list" title={t(scope === 'todo' ? 'emptyT.todo' : 'emptyT.lists')} text={t(scope === 'todo' ? 'empty.todo' : 'empty.lists')}>
                {STARTERS[scope === 'todo' ? 'todo' : 'wishlist'].map((s) => (
                  <AddButton key={s.key} label={t(s.key)} onPress={() => startList(s)} />
                ))}
              </EmptyState>
            ) : active.length > 0 ? (
              <View style={[styles.card, drag.activeId && { overflow: 'visible' }]}>{rowsOf(active, { draggable: true })}</View>
            ) : null}

            <View style={styles.newListRow}>
              <AddButton label={t('lists.newList')} onPress={newList} />
            </View>

            {/* The lists with nothing left on them, folded into one row that
                looks like the rows above it — an icon, a name, what is in it,
                a count — so it reads as something to open, not a footnote. */}
            {finished.length > 0 && (
              <View style={[styles.card, styles.doneCard]}>
                <Pressable
                  onPress={() => setShowFinished((v) => !v)}
                  style={({ pressed }) => [styles.doneRow, pressed && { backgroundColor: theme.isDark ? 'rgba(237,242,239,0.05)' : 'rgba(20,32,28,0.04)' }]}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: showFinished }}
                  accessibilityLabel={`${t('lists.finishedTitle')}, ${finished.length}`}
                >
                  <View style={[styles.doneIcon, { backgroundColor: tint(theme.primary, theme.isDark ? 0.18 : 0.12) }]}>
                    <Glyph name="doneLists" size={22} color={theme.primary} strokeWidth={2} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.doneName}>{t('lists.finishedTitle')}</Text>
                    <Text style={styles.donePreview} numberOfLines={1}>
                      {finished.map((l) => l.name).join(', ')}
                    </Text>
                  </View>
                  <Text style={styles.doneCount}>{finished.length}</Text>
                  <View style={{ transform: [{ rotate: showFinished ? '180deg' : '0deg' }] }}>
                    <Glyph name="down" size={18} color={theme.textSecondary} strokeWidth={2.2} />
                  </View>
                </Pressable>
                {showFinished && <View style={styles.doneOpen}>{rowsOf(finished)}</View>}
              </View>
            )}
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
    newListRow: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: space.sm + 2 },
    doneCard: { marginTop: space.md },
    doneRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 66, paddingVertical: 8, paddingLeft: 12, paddingRight: 14 },
    doneIcon: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
    doneName: { fontFamily: font.display, fontSize: 16.5, lineHeight: 21, color: theme.text },
    donePreview: { fontFamily: font.body, fontSize: 13, lineHeight: 18, marginTop: 2, color: theme.textSecondary },
    doneCount: { fontFamily: font.display, fontSize: 18, color: theme.textSecondary, ...tabular },
    doneOpen: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.border },
  });
}
