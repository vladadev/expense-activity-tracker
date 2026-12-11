import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, Pressable, ScrollView, StyleSheet } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSettings } from '../context/SettingsContext';
import { useCategories } from '../context/CategoriesContext';
import { useWishlistItems } from '../context/WishlistItemsContext';
import { useTheme } from '../context/ThemeContext';
import { useOnQueueFlushed } from '../context/OfflineQueueContext';
import { space, font, tabular, HIT } from '../theme/scale';
import Screen from '../components/Screen';
import StaleNotice from '../components/StaleNotice';
import Money from '../components/AmountText';
import { useToast, useToastLift } from '../components/Toast';
import { Glyph } from '../components/category/CategoryTile';
import ListIcon from '../components/lists/ListIcon';
import ItemRow from '../components/lists/ItemRow';
import SectionHeader from '../components/lists/SectionHeader';
import QuickAddBar from '../components/lists/QuickAddBar';
import TargetSheet from '../components/lists/TargetSheet';
import ItemSheet from '../components/lists/ItemSheet';
import useKeyboardHeight from '../utils/useKeyboardHeight';
import { findCategory, sectionsOf, boughtOf, listSummary, targetOf, resolveTarget } from '../utils/listModel';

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
    hero: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 4, paddingTop: 2, paddingBottom: 14 },
    heroText: { flex: 1, minWidth: 0 },
    name: { fontFamily: font.display, fontSize: 27, lineHeight: 33, color: theme.text },
    summary: { fontFamily: font.body, fontSize: 13, color: theme.textSecondary, marginTop: 2, ...tabular },
    card: { backgroundColor: theme.surface, borderRadius: 18, overflow: 'hidden' },
    emptySection: { fontFamily: font.body, fontSize: 13.5, color: quiet, paddingHorizontal: 16, paddingVertical: 14 },
    empty: { fontFamily: font.body, fontSize: 14.5, color: theme.textSecondary, textAlign: 'center', paddingVertical: space.xl, paddingHorizontal: space.lg },
    boughtToggle: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: HIT, paddingHorizontal: 6, marginTop: 14 },
    boughtText: { fontFamily: font.bodySemiBold, fontSize: 13.5, color: quiet },
    clear: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: HIT, marginTop: 10 },
    clearText: { fontFamily: font.bodySemiBold, fontSize: 14, color: theme.danger },
    more: { width: HIT, height: HIT, alignItems: 'center', justifyContent: 'center' },
  });
}

export default function ListScreen({ navigation, route }) {
  const { t } = useSettings();
  const { theme } = useTheme();
  const toast = useToast();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { wishlistCategories, todoCategories, loaded: categoriesLoaded, refresh: refreshCategories } = useCategories();
  const { items, loaded, refresh: refreshItems, togglePurchased, deleteItem, staleAt } = useWishlistItems();

  const asked = route.params?.folder;
  const scope = asked?.scope === 'todo' || todoCategories.some((c) => String(c._id) === String(asked?._id)) ? 'todo' : 'wishlist';
  const categories = scope === 'todo' ? todoCategories : wishlistCategories;
  const list = findCategory(categories, { id: asked?._id, name: asked?.name, parent: null });
  const lists = useMemo(() => categories.filter((c) => !c.parent).sort((a, b) => (a.order ?? 0) - (b.order ?? 0)), [categories]);

  const [collapsed, setCollapsed] = useState({});
  const [showBought, setShowBought] = useState(false);
  const [ticking, setTicking] = useState({});
  const [hidden, setHidden] = useState(() => new Set());
  const [fresh, setFresh] = useState(() => new Set());
  const [sectionTarget, setSectionTarget] = useState(route.params?.sectionId ?? null);
  const [pickingTarget, setPickingTarget] = useState(false);
  const [openItem, setOpenItem] = useState(null);
  const timers = useRef({});
  const pendingDelete = useRef(null);

  const keyboardUp = useKeyboardHeight() > 0;
  useToastLift(keyboardUp ? 14 : 120);

  useFocusEffect(
    useCallback(() => {
      refreshItems();
    }, [refreshItems])
  );
  useOnQueueFlushed(() => {
    refreshItems();
    refreshCategories();
  });

  // The list was deleted (here or on the other phone): nothing to show.
  useEffect(() => {
    if (categoriesLoaded && !list) navigation.goBack();
  }, [categoriesLoaded, list, navigation]);

  const visible = useMemo(() => items.filter((i) => !hidden.has(i._id)), [items, hidden]);
  const sortBy = list?.sortBy || 'manual';
  const sections = useMemo(() => (list ? sectionsOf(list, categories, visible, sortBy) : []), [list, categories, visible, sortBy]);
  const bought = useMemo(() => (list ? boughtOf(list, categories, visible) : []), [list, categories, visible]);
  const summary = useMemo(() => (list ? listSummary(list, categories, visible) : null), [list, categories, visible]);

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
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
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
      navigation.push('WishlistFolder', { folder: resolved.list, sectionId: resolved.section?._id ?? null });
      return;
    }
    if (resolved.section) setCollapsed((prev) => ({ ...prev, [resolved.section._id]: false }));
  }

  function rows(itemsHere) {
    return itemsHere.map((item, i) => (
      <ItemRow
        key={item._id}
        item={item}
        scope={scope}
        fresh={fresh.has(String(item._id))}
        ticked={!!ticking[item._id]}
        last={i === itemsHere.length - 1}
        onToggle={() => tick(item)}
        onPress={() => setOpenItem(item)}
      />
    ));
  }

  const root = sections[0];
  const parts = sections.slice(1);
  const nothingOpen = summary.open === 0;

  const summaryLine = [
    t('lists.waitingCount', { count: summary.open }),
    scope !== 'todo' && summary.sum ? 'SUM' : null,
    summary.done > 0 ? t(scope === 'todo' ? 'lists.doneCount' : 'lists.boughtCount', { count: summary.done }) : null,
  ].filter(Boolean);

  return (
    <Screen
      title=""
      showBack
      showBell={false}
      headerRight={
        <Pressable style={styles.more} onPress={() => {}} accessibilityRole="button" accessibilityLabel={t('lists.listMenu')}>
          <Glyph name="dots" size={22} color={theme.text} />
        </Pressable>
      }
    >
      <View style={{ flex: 1 }}>
        <StaleNotice at={staleAt} />
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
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
                    {part === 'SUM' ? <Money value={summary.sum.amount} currency={summary.sum.currency} prefix="≈ " style={styles.summary} /> : part}
                  </Text>
                ))}
              </Text>
            </View>
          </View>

          {root.open.length > 0 && <View style={styles.card}>{rows(root.open)}</View>}
          {nothingOpen && parts.length === 0 && loaded && (
            <Text style={styles.empty}>{t(summary.done > 0 ? 'lists.allBoughtHere' : scope === 'todo' ? 'lists.emptyTodoHere' : 'lists.emptyHere')}</Text>
          )}

          {parts.map((section) => {
            const folded = !!collapsed[section.id];
            return (
              <View key={section.id}>
                <SectionHeader
                  section={section}
                  collapsed={folded}
                  scope={scope}
                  onPress={() => setCollapsed((prev) => ({ ...prev, [section.id]: !folded }))}
                  onLongPress={() => {}}
                />
                {!folded &&
                  (section.open.length > 0 ? (
                    <View style={styles.card}>{rows(section.open)}</View>
                  ) : (
                    <View style={styles.card}>
                      <Text style={styles.emptySection}>{t('lists.emptySection')}</Text>
                    </View>
                  ))}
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
                <Text style={styles.boughtText}>{t(scope === 'todo' ? 'lists.doneSection' : 'lists.boughtSection', { count: bought.length })}</Text>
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
        </ScrollView>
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
    </Screen>
  );
}
