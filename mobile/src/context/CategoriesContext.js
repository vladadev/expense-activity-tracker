import React, { createContext, useContext, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import client from '../api/client';
import { cachedGet } from '../api/cachedGet';
import { useHouseholds } from './HouseholdContext';

const CategoriesContext = createContext(null);

let tempSeq = 0;
const SCOPES = ['expense', 'event', 'wishlist', 'todo'];

export function CategoriesProvider({ children }) {
  const { activeId, loaded: householdsLoaded } = useHouseholds();
  const [byScope, setByScope] = useState({ expense: [], event: [], wishlist: [], todo: [] });
  const [loading, setLoading] = useState(true);
  // Mirrors byScope so an optimistic update can capture the pre-change list to
  // revert to, without the mutation having to be a hook with byScope as a dep.
  const byScopeRef = useRef(byScope);
  byScopeRef.current = byScope;

  const refresh = useCallback(async (scope) => {
    const scopesToLoad = scope ? [scope] : SCOPES;
    // allSettled: one scope failing (e.g. a backend that doesn't know a newly
    // added scope yet) must never blank out every other category list.
    const results = await Promise.allSettled(
      scopesToLoad.map((s) => cachedGet('/categories', { params: { scope: s } }))
    );
    setByScope((prev) => {
      const next = { ...prev };
      scopesToLoad.forEach((s, i) => {
        if (results[i].status === 'fulfilled') next[s] = results[i].value.data.categories;
      });
      return next;
    });
  }, []);

  // Reloaded whenever the household being looked at changes, and CLEARED
  // first rather than merged. These lists belong to a particular household:
  // keeping them while the next one loads would show both households' folders
  // at once, which reads as the folders having been copied across.
  //
  // Held until the household list has settled, so the first request is not
  // sent before the app knows which household it is asking about.
  useEffect(() => {
    if (!householdsLoaded) return;
    setByScope({ expense: [], event: [], wishlist: [], todo: [] });
    setLoading(true);
    (async () => {
      try {
        await refresh();
      } catch (err) {
        console.log('Failed to load categories:', err.message);
      } finally {
        setLoading(false);
      }
    })();
  }, [refresh, activeId, householdsLoaded]);

  // Every mutation below used to POST/PUT and then refetch the whole scope:
  // two round trips before the screen changed, which at ~250ms each is the
  // second or two of lag you could feel on every action. The server already
  // returns the updated document, so the list is patched from that response —
  // one round trip — and moves/deletes are applied locally before the request
  // even goes out, since they cannot be rejected for any reason the UI has
  // not already checked. A failure reverts by refetching.
  const patchScope = useCallback((scope, updater) => {
    setByScope((prev) => ({ ...prev, [scope]: updater(prev[scope]) }));
  }, []);

  // Optimistic like the rest: the folder appears on the tap, and the caller
  // gets the placeholder id back so it can highlight the new row immediately
  // rather than waiting for the server to name it.
  // `extras` carries a list's look ({ icon, color }) in the redesigned Lists.
  const addCategory = useCallback(async (scope, name, parent, extras = {}) => {
    const previous = byScopeRef.current[scope];
    const tempId = `temp-cat-${++tempSeq}`;
    const optimistic = { _id: tempId, name, scope, parent: parent || null, order: 9999, pending: true, ...extras };
    patchScope(scope, (list) => [...list, optimistic]);
    try {
      const res = await client.post('/categories', { scope, name, parent: parent || undefined, ...extras });
      patchScope(scope, (list) => list.map((c) => (c._id === tempId ? res.data.category : c)));
      return res.data.category;
    } catch (err) {
      // A write the queue has taken over has NOT failed — it has not been sent yet.
      // Rolling it back here would undo a change in front of someone whose only
      // mistake was being out of signal.
      if (!err.queued) patchScope(scope, () => previous);
      throw err;
    }
  }, [patchScope]);

  const renameCategory = useCallback(async (id, scope, name) => {
    const res = await client.put(`/categories/${id}`, { name });
    patchScope(scope, (list) => list.map((c) => (c._id === id ? res.data.category : c)));
  }, [patchScope]);

  // Any of name, icon, color, sortBy — the redesigned Lists change a list's
  // look and order through this. Applied at once, put back if refused.
  const updateCategory = useCallback(async (id, scope, patch) => {
    const previous = byScopeRef.current[scope];
    patchScope(scope, (list) => list.map((c) => (c._id === id ? { ...c, ...patch } : c)));
    try {
      const res = await client.put(`/categories/${id}`, patch);
      patchScope(scope, (list) => list.map((c) => (c._id === id ? res.data.category : c)));
      return res.data.category;
    } catch (err) {
      if (!err.queued) patchScope(scope, () => previous);
      throw err;
    }
  }, [patchScope]);

  // parent: a folder id, or null to move back out to the root. Sent even when
  // null, since the route distinguishes "move to root" from "do not move" by
  // whether the key is present at all.
  const moveCategory = useCallback(async (id, scope, parent) => {
    const next = parent ?? null;
    const previous = byScopeRef.current[scope];
    patchScope(scope, (list) => list.map((c) => (c._id === id ? { ...c, parent: next } : c)));
    try {
      const res = await client.put(`/categories/${id}`, { parent: next });
      patchScope(scope, (list) => list.map((c) => (c._id === id ? res.data.category : c)));
    } catch (err) {
      if (!err.queued) patchScope(scope, () => previous);
      throw err;
    }
  }, [patchScope]);

  const deleteCategory = useCallback(async (id, scope) => {
    const previous = byScopeRef.current[scope];
    // Subfolders go with the parent on the server, so they must go here too —
    // otherwise they linger as rows pointing at a folder that no longer exists.
    const doomed = new Set([id]);
    let added = true;
    while (added) {
      added = false;
      for (const c of previous) {
        if (!doomed.has(c._id) && c.parent && doomed.has(c.parent)) {
          doomed.add(c._id);
          added = true;
        }
      }
    }
    patchScope(scope, (list) => list.filter((c) => !doomed.has(c._id)));
    try {
      await client.delete(`/categories/${id}`);
    } catch (err) {
      if (!err.queued) patchScope(scope, () => previous);
      throw err;
    }
  }, [patchScope]);

  // Optimistic: reorders locally right away, then persists; reverts via
  // refresh if the server rejects it.
  const reorderCategories = useCallback(async (scope, ids) => {
    // Ids the server has not issued yet cannot be sent to it: a placeholder like
    // "temp-cat-1" is not an ObjectId, and asking Mongo to cast one throws. The
    // pending ones are simply left out — a record the server does not have yet has
    // no order to persist, and it gets one the moment it is created.
    const realIds = ids.filter((id) => !String(id).startsWith('temp-'));
    const orderById = {};
    ids.forEach((id, i) => {
      orderById[id] = i;
    });
    setByScope((prev) => {
      const next = prev[scope].map((c) => (orderById[c._id] != null ? { ...c, order: orderById[c._id] } : c));
      next.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      return { ...prev, [scope]: next };
    });
    try {
      if (realIds.length > 0) await client.put('/categories/reorder', { ids: realIds });
    } catch (err) {
      if (!err.queued) await refresh(scope);
      throw err;
    }
  }, [patchScope, refresh]);

  // Held still between changes, so the screens that read categories re-render
  // when the categories do, not whenever this provider does.
  const value = useMemo(
    () => ({
      expenseCategories: byScope.expense,
      eventCategories: byScope.event,
      wishlistCategories: byScope.wishlist,
      todoCategories: byScope.todo,
      loading,
      refresh,
      addCategory,
      renameCategory,
      updateCategory,
      moveCategory,
      deleteCategory,
      reorderCategories,
    }),
    [byScope, loading, refresh, addCategory, renameCategory, updateCategory, moveCategory, deleteCategory, reorderCategories]
  );

  return <CategoriesContext.Provider value={value}>{children}</CategoriesContext.Provider>;
}

export function useCategories() {
  const ctx = useContext(CategoriesContext);
  if (!ctx) throw new Error('useCategories must be used within CategoriesProvider');
  return ctx;
}
