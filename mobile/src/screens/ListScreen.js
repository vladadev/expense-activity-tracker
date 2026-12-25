import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, Pressable, ScrollView, StyleSheet, Alert, Animated } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSettings } from '../context/SettingsContext';
import { useCategories } from '../context/CategoriesContext';
import { useWishlistItems } from '../context/WishlistItemsContext';
import { useTheme } from '../context/ThemeContext';
import { useOnQueueFlushed, useOfflineQueue } from '../context/OfflineQueueContext';
import { space, font, tabular, HIT } from '../theme/scale';
import Screen from '../components/Screen';
import EmptyState from '../components/EmptyState';
import StaleNotice from '../components/StaleNotice';
import Money from '../components/AmountText';
import { useToast, useToastLift } from '../components/Toast';
import { Glyph } from '../components/category/CategoryTile';
import ListIcon from '../components/lists/ListIcon';
import ItemRow from '../components/lists/ItemRow';
import SectionHeader from '../components/lists/SectionHeader';
import CarryHint from '../components/lists/CarryHint';
import useCarryItems from '../components/lists/useCarryItems';
import useOnceHint from '../utils/useOnceHint';
import QuickAddBar from '../components/lists/QuickAddBar';
import TargetSheet from '../components/lists/TargetSheet';
import ItemSheet from '../components/lists/ItemSheet';
import ActionSheet from '../components/lists/ActionSheet';
import NameSheet from '../components/lists/NameSheet';
import NewListSheet from '../components/lists/NewListSheet';
import { deleteSectionKeepingItems } from '../utils/listActions';
import useKeyboardHeight from '../utils/useKeyboardHeight';
import { findCategory, sectionsOf, boughtOf, listSummary, targetOf, resolveTarget, childrenOf, subtreeIds } from '../utils/listModel';
import { saveRefused } from '../utils/refused';

// How long a ticked thing stays where it was, struck through, before it moves
// to "Kupljeno" — long enough to take a slip back, short enough not to wait on.
const GRACE_MS = 1000;
// How long a thing that just arrived keeps its green.
const FRESH_MS = 2600;
// "Obriši kupljeno" waits this long for "Vrati" — the toast's own undo time.
const UNDO_MS = 5000;

function createStyles(theme) {
  const quiet = theme.isDark ? '#6F8078' : '#8D948E';
  return StyleSheet.create({
    content: { paddingHorizontal: space.md, paddingBottom: space.lg },
    hero: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
      paddingHorizontal: 4,
      paddingTop: 2,
      paddingBottom: 14,
    },
    heroText: { flex: 1, minWidth: 0 },
    name: {
      fontFamily: font.display,
      fontSize: 27,
      lineHeight: 33,
      color: theme.text,
    },
    summary: {
      fontFamily: font.body,
      fontSize: 13,
      color: theme.textSecondary,
      marginTop: 2,
      ...tabular,
    },
    card: {
      backgroundColor: theme.surface,
      borderRadius: 18,
      overflow: 'hidden',
    },
    emptySection: {
      fontFamily: font.body,
      fontSize: 13.5,
      color: quiet,
      paddingHorizontal: 16,
      paddingVertical: 14,
    },
    empty: {
      fontFamily: font.body,
      fontSize: 14.5,
      color: theme.textSecondary,
      textAlign: 'center',
      paddingVertical: space.xl,
      paddingHorizontal: space.lg,
    },
    boughtToggle: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      minHeight: HIT,
      paddingHorizontal: 6,
      marginTop: 14,
    },
    boughtText: { fontFamily: font.bodySemiBold, fontSize: 13.5, color: quiet },
    clear: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      minHeight: HIT,
      marginTop: 10,
    },
    clearText: {
      fontFamily: font.bodySemiBold,
      fontSize: 14,
      color: theme.danger,
    },
    carried: {
      position: 'absolute',
      top: 0,
      borderRadius: 16,
      borderWidth: 1.5,
      overflow: 'hidden',
      elevation: 10,
      shadowColor: '#000',
      shadowOpacity: 0.28,
      shadowRadius: 14,
      shadowOffset: { width: 0, height: 10 },
    },
    dropLine: { position: 'absolute', height: 3, borderRadius: 2 },
    more: {
      width: HIT,
      height: HIT,
      alignItems: 'center',
      justifyContent: 'center',
    },
  });
}

export default function ListScreen({ navigation, route }) {
  const { t, currency: homeCurrency } = useSettings();
  const { theme } = useTheme();
  const toast = useToast();
  const { count: queuedWrites } = useOfflineQueue();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const {
    wishlistCategories,
    todoCategories,
    loading: categoriesLoading,
    refresh: refreshCategories,
    addCategory,
    renameCategory,
    updateCategory,
    reorderCategories,
    deleteCategory,
  } = useCategories();
  const { items, loaded, refresh: refreshItems, togglePurchased, deleteItem, updateItem, reorderItems, dropItemsIn, staleAt } = useWishlistItems();

  const asked = route.params?.folder;
  const scope = asked?.scope === 'todo' || todoCategories.some((c) => String(c._id) === String(asked?._id)) ? 'todo' : 'wishlist';
  const categories = scope === 'todo' ? todoCategories : wishlistCategories;
  const list = findCategory(categories, {
    id: asked?._id,
    name: asked?.name,
    parent: null,
  });
  const lists = useMemo(() => categories.filter((c) => !c.parent).sort((a, b) => (a.order ?? 0) - (b.order ?? 0)), [categories]);

  const [collapsed, setCollapsed] = useState({});
  const [showBought, setShowBought] = useState(false);
  const [ticking, setTicking] = useState({});
  const [hidden, setHidden] = useState(() => new Set());
  const [fresh, setFresh] = useState(() => new Set());
  const [sectionTarget, setSectionTarget] = useState(route.params?.sectionId ?? null);
  const [pickingTarget, setPickingTarget] = useState(false);
  const [openItem, setOpenItem] = useState(null);
  const [menu, setMenu] = useState(false);
  // { kind: 'renameList' | 'addSection' | 'renameSection', section? }
  const [naming, setNaming] = useState(null);
  const [restyling, setRestyling] = useState(false);
  const [sectionMenu, setSectionMenu] = useState(null);
  const deleting = useRef(false);
  const timers = useRef({});
  const pendingDelete = useRef(null);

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

  // The list was deleted (here or on the other phone): nothing to show.
  useEffect(() => {
    if (!categoriesLoading && !list && !deleting.current) navigation.goBack();
  }, [categoriesLoading, list, navigation]);

  const visible = useMemo(() => items.filter((i) => !hidden.has(i._id)), [items, hidden]);
  const sortBy = list?.sortBy || 'manual';
  const sections = useMemo(() => (list ? sectionsOf(list, categories, visible, sortBy, homeCurrency) : []), [list, categories, visible, sortBy, homeCurrency]);
  const bought = useMemo(() => (list ? boughtOf(list, categories, visible) : []), [list, categories, visible]);
  const summary = useMemo(() => (list ? listSummary(list, categories, visible, { preferred: homeCurrency }) : null), [list, categories, visible, homeCurrency]);

  const [carryHint, dismissCarryHint] = useOnceHint('listCarry');
  const carry = useCarryItems({
    sections,
    collapsed,
    sortBy,
    onDrop: dropCarried,
    onPickUp: () => {
      if (carryHint) dismissCarryHint();
    },
  });

  // Whatever arrives while the list is open glows for a moment, so the eye
  // finds where it went. Everything there on opening is simply there.
  const seen = useRef(null);
  useEffect(() => {
    if (!list) return;
    const ids = sections.flatMap((s) => s.open.map((i) => String(i._id)));
    if (seen.current == null) {
      seen.current = new Set(ids);
      return;
    }
    const arrived = ids.filter((id) => !seen.current.has(id));
    for (const id of ids) seen.current.add(id);
    if (arrived.length === 0) return;
    setFresh((prev) => new Set([...prev, ...arrived]));
    setTimeout(() => {
      setFresh((prev) => {
        const next = new Set(prev);
        for (const id of arrived) next.delete(id);
        return next;
      });
    }, FRESH_MS);
  }, [list, sections]);

  // Opened from a notification: light the items it was about, the same way
  // items arriving from the other phone are lit.
  const highlight = route.params?.highlight;
  useEffect(() => {
    if (!highlight?.length) return undefined;
    const ids = highlight.map(String);
    setFresh((prev) => new Set([...prev, ...ids]));
    const timer = setTimeout(() => {
      setFresh((prev) => {
        const next = new Set(prev);
        for (const id of ids) next.delete(id);
        return next;
      });
    }, FRESH_MS);
    return () => clearTimeout(timer);
  }, [highlight]);
  // A bought item sits in the folded "bought" part; open it, or the item the
  // notification was about would be lit where no one can see it.
  const openedBought = useRef(false);
  useEffect(() => {
    if (openedBought.current || !highlight?.length || !loaded) return;
    const ids = new Set(highlight.map(String));
    if (items.some((i) => ids.has(String(i._id)) && i.purchased)) {
      openedBought.current = true;
      setShowBought(true);
    }
  }, [highlight, items, loaded]);

  // Leaving with a tick or a clear-out still waiting does it now, not never.
  useEffect(
    () => () => {
      for (const { timer, item } of Object.values(timers.current)) {
        clearTimeout(timer);
        togglePurchased(item).catch(() => {});
      }
      if (pendingDelete.current) {
        clearTimeout(pendingDelete.current.timer);
        for (const id of pendingDelete.current.ids) deleteItem(id).catch(() => {});
        // Its "Vrati" belonged to this screen; left on the next one it would
        // promise an undo it can no longer do.
        toast.dismiss();
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  if (!list) return <Screen title="" showBack showBell={false} />;

  // The bar adds to this list, or to the section last picked inside it.
  const section = categories.find((c) => String(c._id) === String(sectionTarget) && String(c.parent) === String(list._id));
  const target = targetOf(list, section || null);

  function tick(item) {
    const id = item._id;
    const waiting = timers.current[id];
    if (waiting) {
      clearTimeout(waiting.timer);
      delete timers.current[id];
      setTicking((prev) => ({ ...prev, [id]: false }));
      return;
    }
    setTicking((prev) => ({ ...prev, [id]: true }));
    const timer = setTimeout(() => {
      delete timers.current[id];
      setTicking((prev) => ({ ...prev, [id]: false }));
      togglePurchased(item).catch(() => toast.error(t('toast.saveFailed')));
    }, GRACE_MS);
    timers.current[id] = { timer, item };
  }

  function untick(item) {
    togglePurchased(item).catch(() => toast.error(t('toast.saveFailed')));
  }

  function clearBought() {
    const ids = bought.map((i) => i._id);
    if (ids.length === 0) return;
    if (pendingDelete.current) {
      clearTimeout(pendingDelete.current.timer);
      for (const id of pendingDelete.current.ids) deleteItem(id).catch(() => {});
    }
    setHidden((prev) => new Set([...prev, ...ids]));
    const timer = setTimeout(() => {
      pendingDelete.current = null;
      Promise.allSettled(ids.map((id) => deleteItem(id))).then((results) => {
        if (results.some((r) => r.status === 'rejected' && !r.reason?.queued)) toast.error(t('toast.saveFailed'));
      });
    }, UNDO_MS);
    pendingDelete.current = { timer, ids };
    toast.undo(t('lists.clearedBought', { count: ids.length }), () => {
      clearTimeout(timer);
      pendingDelete.current = null;
      setHidden((prev) => {
        const next = new Set(prev);
        for (const id of ids) next.delete(id);
        return next;
      });
    });
  }

  function openFromToast(where) {
    const resolved = resolveTarget(categories, where);
    if (!resolved) return;
    if (String(resolved.list._id) !== String(list._id)) {
      navigation.push('WishlistFolder', {
        folder: resolved.list,
        sectionId: resolved.section?._id ?? null,
      });
      return;
    }
    if (resolved.section) setCollapsed((prev) => ({ ...prev, [resolved.section._id]: false }));
  }

  const failed = (err) => {
    if (!err?.queued) toast.error(saveRefused(err, t));
  };

  function pickFromMenu(key) {
    if (key === 'addSection') setNaming({ kind: 'addSection' });
    else if (key === 'rename') setNaming({ kind: 'renameList' });
    else if (key === 'look') setRestyling(true);
    else if (key === 'sort')
      updateCategory(list._id, scope, {
        sortBy: sortBy === 'price' ? 'manual' : 'price',
      }).catch(failed);
    else if (key === 'clearBought') {
      setShowBought(true);
      clearBought();
    } else if (key === 'delete') confirmDeleteList();
  }

  function confirmDeleteList() {
    const inside = items.filter((i) => subtreeIds(categories, list._id).includes(String(i.category))).length;
    const sectionCount = childrenOf(categories, list._id).length;
    const body =
      inside === 0
        ? t('lists.deleteListEmpty')
        : sectionCount > 0
          ? t('lists.deleteListBodySections', {
              count: inside,
              sections: sectionCount,
            })
          : t('lists.deleteListBody', { count: inside });
    Alert.alert(t('lists.deleteListTitle', { name: list.name }), body, [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: () => {
          deleting.current = true;
          const ids = subtreeIds(categories, list._id);
          navigation.goBack();
          deleteCategory(list._id, scope)
            .then(() => dropItemsIn(ids))
            .catch((err) => {
              if (err?.queued) dropItemsIn(ids);
              else toast.error(t('toast.saveFailed'));
            });
        },
      },
    ]);
  }

  function saveName(name) {
    if (naming?.kind === 'renameList') renameCategory(list._id, scope, name).catch(failed);
    else if (naming?.kind === 'addSection') addCategory(scope, name, list._id).catch(failed);
    else if (naming?.kind === 'renameSection') renameCategory(naming.section._id, scope, name).catch(failed);
  }

  const sectionSiblings = list ? childrenOf(categories, list._id) : [];
  const sectionMenuAt = sectionMenu ? sectionSiblings.findIndex((c) => String(c._id) === String(sectionMenu._id)) : -1;

  function pickFromSectionMenu(key) {
    const section = sectionMenu;
    if (!section) return;
    const siblings = childrenOf(categories, list._id);
    const at = siblings.findIndex((c) => String(c._id) === String(section._id));
    if (key === 'rename') setNaming({ kind: 'renameSection', section });
    else if (key === 'up' || key === 'down') {
      const to = key === 'up' ? at - 1 : at + 1;
      if (at < 0 || to < 0 || to >= siblings.length) return;
      const ids = siblings.map((c) => c._id);
      [ids[at], ids[to]] = [ids[to], ids[at]];
      reorderCategories(scope, ids).catch(failed);
    } else if (key === 'delete') {
      deleteSectionKeepingItems({
        section,
        list,
        items,
        updateItem,
        deleteCategory,
        scope,
        queueBusy: queuedWrites > 0,
      })
        .then(() => toast.success(t('lists.sectionDeleted', { name: section.name })))
        .catch((err) => (err?.pending ? toast.error(t('lists.sectionWaits')) : failed(err)));
    }
  }

  // A carried item lands: a new place in its section, or another section.
  // A move says where it went and can be taken back; a reorder shows itself.
  function dropCarried(outcome, item) {
    if (outcome.kind === 'byPrice') {
      toast.info(t('lists.byPrice'));
      return undefined;
    }
    if (outcome.kind === 'reorder') {
      return reorderItems(outcome.ids).catch((err) => {
        failed(err);
        throw err;
      });
    }
    const nameOf = (id) => (String(id) === String(list._id) ? list.name : categories.find((c) => String(c._id) === String(id))?.name || '');
    const moving = updateItem(item._id, { category: outcome.toSectionId });
    if (outcome.ids) reorderItems(outcome.ids).catch(failed);
    toast.moved(t('lists.movedTo', { item: item.title, section: nameOf(outcome.toSectionId) }), () => {
      updateItem(item._id, { category: outcome.fromSectionId }).catch(failed);
      if (outcome.fromIds) {
        const back = [...outcome.fromIds];
        back.splice(outcome.fromIndex, 0, String(item._id));
        reorderItems(back).catch(failed);
      }
    });
    return moving.catch((err) => {
      failed(err);
      throw err;
    });
  }

  function rows(itemsHere, sectionId) {
    return itemsHere.map((item, i) => {
      // Not yet on the server: it cannot be moved by an id it does not have.
      const carriable = !String(item._id).startsWith('temp-');
      return (
        <Animated.View key={item._id} {...carry.rowProps(item._id)}>
          <ItemRow
            item={item}
            scope={scope}
            fresh={fresh.has(String(item._id))}
            ticked={!!ticking[item._id]}
            last={i === itemsHere.length - 1}
            onToggle={() => tick(item)}
            onPress={() => setOpenItem(item)}
            onLongPress={carriable ? () => carry.pickUp(item, sectionId) : undefined}
            onPressOut={carry.letGo}
          />
        </Animated.View>
      );
    });
  }

  const root = sections[0];
  const parts = sections.slice(1);
  // The hint goes under the first card with rows in it, and only where there
  // is something to carry.
  const hintUnder =
    carryHint && summary.open >= 2
      ? root.open.length > 0
        ? root.id
        : parts.find((p) => !collapsed[p.id] && p.open.length > 0)?.id || null
      : null;
  const nothingOpen = summary.open === 0;

  const summaryLine = [
    t('lists.waitingCount', { count: summary.open }),
    scope !== 'todo' && summary.sum ? 'SUM' : null,
    summary.done > 0
      ? t(scope === 'todo' ? 'lists.doneCount' : 'lists.boughtCount', {
          count: summary.done,
        })
      : null,
  ].filter(Boolean);

  return (
    <Screen
      title=""
      showBack
      showBell={false}
      headerRight={
        <Pressable style={styles.more} onPress={() => setMenu(true)} accessibilityRole="button" accessibilityLabel={t('lists.listMenu')}>
          <Glyph name="dots" size={22} color={theme.text} />
        </Pressable>
      }
    >
      <View style={{ flex: 1 }}>
        <StaleNotice at={staleAt} />
        <View style={{ flex: 1 }} {...carry.boxProps}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" {...carry.scrollProps}>
          <View {...carry.contentProps}>
          <View style={styles.hero}>
            <ListIcon list={list} lists={lists} size={48} progress={summary.total ? summary.progress : 0} />
            <View style={styles.heroText}>
              <Text style={styles.name} numberOfLines={2}>
                {list.name}
              </Text>
              <Text style={styles.summary} numberOfLines={1}>
                {summaryLine.map((part, i) => (
                  <Text key={part}>
                    {i > 0 ? ' · ' : ''}
                    {part === 'SUM' ? (
                      <Money value={summary.sum.amount} currency={summary.sum.currency} prefix="≈ " style={styles.summary} />
                    ) : (
                      part
                    )}
                  </Text>
                ))}
              </Text>
            </View>
          </View>

          {root.open.length > 0 && <View style={styles.card}>{rows(root.open, root.id)}</View>}
          {hintUnder === root.id && <CarryHint onClose={dismissCarryHint} />}
          {nothingOpen && parts.length === 0 && loaded && (
            <EmptyState
              size="compact"
              pose={summary.done > 0 ? 'cheer' : 'list'}
              title={t(summary.done > 0 ? 'emptyT.allBought' : scope === 'todo' ? 'emptyT.todoHere' : 'emptyT.listHere')}
              text={t(summary.done > 0 ? 'lists.allBoughtHere' : scope === 'todo' ? 'lists.emptyTodoHere' : 'lists.emptyHere')}
            />
          )}

          {parts.map((section) => {
            const folded = !!collapsed[section.id];
            return (
              <View key={section.id}>
                <View {...carry.headProps(section.id)}>
                  <SectionHeader
                    section={section}
                    collapsed={folded}
                    scope={scope}
                    dropHere={!!carry.target && !carry.target.own && carry.target.sectionId === section.id}
                    onPress={() => setCollapsed((prev) => ({ ...prev, [section.id]: !folded }))}
                    onLongPress={() => setSectionMenu(categories.find((c) => String(c._id) === section.id) || null)}
                  />
                </View>
                {!folded &&
                  (section.open.length > 0 ? (
                    <View style={styles.card}>{rows(section.open, section.id)}</View>
                  ) : (
                    <View style={styles.card}>
                      <Text style={styles.emptySection}>{t('lists.emptySection')}</Text>
                    </View>
                  ))}
                {hintUnder === section.id && <CarryHint onClose={dismissCarryHint} />}
              </View>
            );
          })}

          {bought.length > 0 && (
            <>
              <Pressable
                style={styles.boughtToggle}
                onPress={() => setShowBought((v) => !v)}
                accessibilityRole="button"
                accessibilityState={{ expanded: showBought }}
              >
                <Text style={styles.boughtText}>
                  {t(scope === 'todo' ? 'lists.doneSection' : 'lists.boughtSection', { count: bought.length })}
                </Text>
                <Glyph name={showBought ? 'down' : 'chev'} size={15} color={theme.textSecondary} strokeWidth={2.2} />
              </Pressable>
              {showBought && (
                <>
                  <View style={styles.card}>
                    {bought.map((item, i) => (
                      <ItemRow
                        key={item._id}
                        item={item}
                        scope={scope}
                        bought
                        last={i === bought.length - 1}
                        onToggle={() => untick(item)}
                        onPress={() => setOpenItem(item)}
                      />
                    ))}
                  </View>
                  <Pressable style={styles.clear} onPress={clearBought} accessibilityRole="button">
                    <Glyph name="trash" size={17} color={theme.danger} />
                    <Text style={styles.clearText}>{t(scope === 'todo' ? 'lists.clearDone' : 'lists.clearBought')}</Text>
                  </Pressable>
                </>
              )}
            </>
          )}
          {carry.target?.lineY != null && carry.overlay && (
            <View
              pointerEvents="none"
              style={[styles.dropLine, { top: carry.target.lineY - 1.5, left: carry.overlay.left, width: carry.overlay.width, backgroundColor: theme.primary }]}
            />
          )}
          {carry.overlay && (
            <Animated.View
              pointerEvents="none"
              style={[
                styles.carried,
                { left: carry.overlay.left, width: carry.overlay.width, backgroundColor: theme.surface, borderColor: theme.primary },
                carry.overlay.style,
              ]}
            >
              <ItemRow item={carry.carried.item} scope={scope} last />
            </Animated.View>
          )}
          </View>
        </ScrollView>
        </View>
        <QuickAddBar scope={scope} target={target} onPickTarget={() => setPickingTarget(true)} onOpen={openFromToast} />
      </View>
      <TargetSheet
        visible={pickingTarget}
        scope={scope}
        value={target}
        only={list._id}
        onPick={(picked) => setSectionTarget(picked.sectionId)}
        onClose={() => setPickingTarget(false)}
      />
      <ItemSheet item={openItem} scope={scope} visible={!!openItem} onClose={() => setOpenItem(null)} />
      <ActionSheet
        visible={menu}
        title={list.name}
        actions={[
          { key: 'addSection', icon: 'layers', label: t('lists.addSection') },
          { key: 'rename', icon: 'pencil', label: t('lists.renameList') },
          { key: 'look', icon: 'swatch', label: t('lists.iconAndColor') },
          ...(scope !== 'todo'
            ? [
                {
                  key: 'sort',
                  icon: 'sort',
                  label: t('lists.sortOrder'),
                  detail: t(sortBy === 'price' ? 'lists.sortPrice' : 'lists.sortManual'),
                },
              ]
            : []),
          ...(bought.length > 0
            ? [
                {
                  key: 'clearBought',
                  icon: 'check',
                  label: t(scope === 'todo' ? 'lists.clearDone' : 'lists.clearBought'),
                  detail: String(bought.length),
                },
              ]
            : []),
          {
            key: 'delete',
            icon: 'trash',
            label: t('lists.deleteList'),
            destructive: true,
          },
        ]}
        onPick={pickFromMenu}
        onClose={() => setMenu(false)}
      />
      <ActionSheet
        visible={!!sectionMenu}
        title={sectionMenu?.name}
        actions={[
          { key: 'rename', icon: 'pencil', label: t('lists.renameSection') },
          ...(sectionMenuAt > 0 ? [{ key: 'up', icon: 'sort', label: t('lists.moveUp') }] : []),
          ...(sectionMenuAt >= 0 && sectionMenuAt < sectionSiblings.length - 1
            ? [{ key: 'down', icon: 'sort', label: t('lists.moveDown') }]
            : []),
          {
            key: 'delete',
            icon: 'trash',
            label: t('lists.deleteSection'),
            detail: t('lists.itemsStay'),
            destructive: true,
          },
        ]}
        onPick={pickFromSectionMenu}
        onClose={() => setSectionMenu(null)}
      />
      <NameSheet
        visible={!!naming}
        title={t(
          naming?.kind === 'addSection'
            ? 'lists.addSection'
            : naming?.kind === 'renameSection'
              ? 'lists.renameSection'
              : 'lists.renameList',
        )}
        initial={naming?.kind === 'renameList' ? list.name : naming?.kind === 'renameSection' ? naming.section.name : ''}
        placeholder={t('lists.sectionPlaceholder')}
        action={t(naming?.kind === 'addSection' ? 'lists.add' : 'lists.saveLook')}
        onSave={saveName}
        onClose={() => setNaming(null)}
      />
      <NewListSheet visible={restyling} scope={scope} list={list} onClose={() => setRestyling(false)} />
    </Screen>
  );
}
