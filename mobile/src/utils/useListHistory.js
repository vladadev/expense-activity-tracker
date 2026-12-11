import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useWishlistItems } from '../context/WishlistItemsContext';
import { useCategories } from '../context/CategoriesContext';
import { emptyHistory, recordSeen, suggest } from './listHistory';
import { subtreeIds } from './listModel';

// One list's history (see listHistory.js), kept on this phone per household
// and list, and fed with whatever the list holds each time it changes.
//
// Items with a placeholder id are skipped: the same item comes back moments
// later under its real id, and counting both would make every new thing "2×".

const WRITE_AFTER_MS = 1000;

export default function useListHistory(householdId, listId) {
  const { items } = useWishlistItems();
  const { wishlistCategories, todoCategories } = useCategories();
  const key =
    householdId && listId && !String(listId).startsWith('temp-')
      ? `listHistory:v1:${householdId}:${listId}`
      : null;

  const [history, setHistory] = useState(emptyHistory);
  const [loadedKey, setLoadedKey] = useState(null);

  useEffect(() => {
    let alive = true;
    setHistory(emptyHistory());
    setLoadedKey(null);
    if (!key) return undefined;
    AsyncStorage.getItem(key)
      .catch(() => null)
      .then((raw) => {
        if (!alive) return;
        let stored = null;
        try {
          stored = raw ? JSON.parse(raw) : null;
        } catch {
          stored = null;
        }
        setHistory(stored && stored.entries && stored.seen ? stored : emptyHistory());
        setLoadedKey(key);
      });
    return () => {
      alive = false;
    };
  }, [key]);

  const listItems = useMemo(() => {
    if (!listId) return [];
    const ids = new Set(subtreeIds([...wishlistCategories, ...todoCategories], listId));
    return items.filter((i) => ids.has(String(i.category)) && !String(i._id).startsWith('temp-'));
  }, [items, wishlistCategories, todoCategories, listId]);

  const ready = loadedKey != null && loadedKey === key;
  useEffect(() => {
    if (!ready) return;
    setHistory((h) => recordSeen(h, listItems, new Date()));
  }, [ready, listItems]);

  // Written a second after the last change, and at once when the list closes.
  const pending = useRef(null);
  useEffect(() => {
    if (!ready) return undefined;
    pending.current = { key, history };
    const timer = setTimeout(() => {
      AsyncStorage.setItem(key, JSON.stringify(history)).catch(() => {});
      pending.current = null;
    }, WRITE_AFTER_MS);
    return () => clearTimeout(timer);
  }, [ready, key, history]);
  useEffect(
    () => () => {
      const last = pending.current;
      if (last) AsyncStorage.setItem(last.key, JSON.stringify(last.history)).catch(() => {});
    },
    []
  );

  const suggestFor = useCallback((query, openItems) => suggest(history, query, openItems), [history]);

  return { history, listItems, suggestFor };
}
