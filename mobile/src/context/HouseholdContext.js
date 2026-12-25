import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import client from '../api/client';
import { forgetHousehold, freshGet, lastCopy } from '../api/cachedGet';
import { setActiveHouseholdId, activeHouseholdKey } from '../api/activeHousehold';
import { membershipLostPaused, onMembershipLost, pauseMembershipLost } from '../api/membershipLost';
import { useAuth } from './AuthContext';

// Which households this account belongs to, and which one it is looking at.
//
// One at a time, the way Discord shows one server at a time: everything on
// screen belongs to the active household, and switching changes all of it at
// once. The alternative — everything added up across households — would make
// a private expense show up in a shared total, which is the opposite of why
// somebody keeps two.
//
// The choice is remembered per account, so opening the app puts you back
// where you were rather than somewhere arbitrary.

const HouseholdContext = createContext(null);

const activeKey = activeHouseholdKey;

// The list is about the person, so it is asked for without a household.
const ABOUT_ME = { noHousehold: true };

// While a request to be let in waits, how often to look whether it was
// answered. A push says so too, but not to everybody.
const LOOK_EVERY_MS = 30000;

const byId = (list, id) => list.find((h) => String(h.id) === String(id)) || null;
const isWaiting = (r) => r.status === 'waiting';

export function HouseholdProvider({ children }) {
  const { user } = useAuth();
  const [households, setHouseholds] = useState([]);
  const [activeId, setActiveIdState] = useState(null);
  const [loaded, setLoaded] = useState(false);
  // What this person asked to be let into: { id, status, createdAt }.
  const [requests, setRequests] = useState([]);
  // Codes made on this phone since it was opened, by household. The server
  // keeps no readable copy, and neither does the phone's storage.
  const [codes, setCodes] = useState({});
  // News for whoever draws it: a household they were taken out of
  // ({ id, name, to }), and one they were let into ({ id, name }).
  const [lost, setLost] = useState(null);
  const [approved, setApproved] = useState(null);

  // What is on screen, for the functions below that run between two draws.
  const nowRef = useRef({ list: null, requests: [], activeId: null });

  // Set before any request goes out, not in an effect afterwards: a screen
  // that fetches on mount would otherwise send the first request with no
  // household on it.
  const apply = useCallback((id) => {
    setActiveHouseholdId(id);
    nowRef.current.activeId = id ? String(id) : null;
    setActiveIdState(nowRef.current.activeId);
  }, []);

  const goTo = useCallback(
    (id) => {
      apply(id);
      // Remembered per account, since two people share a phone during testing.
      if (user && id) AsyncStorage.setItem(activeKey(user.id), String(id)).catch(() => {});
    },
    [apply, user]
  );

  const loadingRef = useRef(null);
  const read = useCallback(async () => {
    const now = nowRef.current;
    try {
      // What was known before: on screen, or from the last time the app was open.
      const last = now.list ? { households: now.list, requests: now.requests } : await lastCopy('/households', ABOUT_ME);
      const before = last?.households || [];
      const askedBefore = last?.requests || [];
      const res = await freshGet('/households', ABOUT_ME);
      // Signed out meanwhile.
      if (nowRef.current !== now) return null;
      const list = res.data.households || [];
      const asked = res.data.requests || [];

      const remembered = now.activeId || (await AsyncStorage.getItem(activeKey(user.id)).catch(() => null));
      const next = byId(list, remembered) || list[0] || null;
      // A remembered household the account is not in falls back to the first
      // one rather than leaving the app pointed at something it cannot read.
      // They are told, unless it was their own doing or the list is an old
      // copy, which cannot know.
      if (remembered && !res.stale && !byId(list, remembered) && !membershipLostPaused()) {
        await forgetHousehold(remembered);
        setLost({ id: String(remembered), name: byId(before, remembered)?.name || null, to: next && { id: next.id, name: next.name } });
      }
      if (askedBefore.some((r) => isWaiting(r) && !asked.some((a) => a.id === r.id))) {
        const fresh = list.find((h) => !byId(before, h.id));
        if (fresh) setApproved({ id: fresh.id, name: fresh.name });
      }

      now.list = list;
      now.requests = asked;
      setHouseholds(list);
      setRequests(asked);
      if (next && String(next.id) === String(remembered)) apply(next.id);
      else goTo(next?.id || null);
      // An old copy is no answer to "am I in it now".
      return res.stale ? null : list;
    } catch (err) {
      // Offline with nothing cached. The server falls back to the caller's
      // most recent household when no header arrives, so the app still works;
      // it just cannot offer a switcher yet.
      return null;
    } finally {
      setLoaded(true);
    }
  }, [user, apply, goTo]);

  // One read at a time: a screen of refused requests asks for one each.
  const load = useCallback(async () => {
    if (!user) return null;
    if (!loadingRef.current) {
      loadingRef.current = read().finally(() => {
        loadingRef.current = null;
      });
    }
    return loadingRef.current;
  }, [user, read]);

  // After something this phone has just changed. A read already on its way
  // may be from before it.
  const reload = useCallback(async () => {
    await loadingRef.current;
    return load();
  }, [load]);

  useEffect(() => {
    if (!user) {
      nowRef.current = { list: null, requests: [], activeId: null };
      loadingRef.current = null;
      setHouseholds([]);
      setRequests([]);
      setCodes({});
      setLost(null);
      setApproved(null);
      apply(null);
      setLoaded(false);
      return;
    }
    load();
  }, [user, load, apply]);

  useEffect(() => onMembershipLost(() => load()), [load]);

  const waiting = requests.some(isWaiting);
  useEffect(() => {
    if (!waiting) return undefined;
    const timer = setInterval(load, LOOK_EVERY_MS);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') load();
    });
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [waiting, load]);

  const switchTo = useCallback(
    async (id) => {
      if (!id || String(id) === nowRef.current.activeId) return;
      goTo(id);
    },
    [goTo]
  );

  const create = useCallback(
    async (name) => {
      const res = await client.post('/households', { name });
      const created = res.data.household;
      await reload();
      await switchTo(created.id);
      return created;
    },
    [reload, switchTo]
  );

  // A code gets somebody as far as the door: a member of the household has to
  // let them in. `format` tells the server that this app knows that.
  const join = useCallback(
    async (code) => {
      const res = await client.post('/households/join', { code, format: 2 });
      await reload();
      return res.data.request;
    },
    [reload]
  );

  // Takes back a request, or puts away the note that it was declined.
  const withdraw = useCallback(
    async (id) => {
      await client.delete(`/households/requests/${id}`);
      nowRef.current.requests = nowRef.current.requests.filter((r) => r.id !== id);
      setRequests(nowRef.current.requests);
    },
    []
  );

  const makeInvite = useCallback(async () => {
    const household = nowRef.current.activeId;
    const { inviteCode, expiresAt } = (await client.post('/households/invite', { format: 2 })).data;
    const made = { code: inviteCode, expiresAt };
    setCodes((all) => ({ ...all, [household]: made }));
    return made;
  }, []);

  const cancelInvite = useCallback(async () => {
    const household = nowRef.current.activeId;
    await client.delete('/households/invite');
    setCodes((all) => ({ ...all, [household]: null }));
  }, []);

  const leave = useCallback(
    async (confirmName) => {
      const release = pauseMembershipLost();
      try {
        const left = nowRef.current.activeId;
        const res = await client.post('/households/leave', { confirmName });
        const next = res.data.household;
        goTo(next.id);
        await forgetHousehold(left);
        await reload();
        return next;
      } finally {
        release();
      }
    },
    [goTo, reload]
  );

  const clearLost = useCallback(() => setLost(null), []);
  const clearApproved = useCallback(() => setApproved(null), []);
  const minted = (activeId && codes[activeId]) || null;

  const active = useMemo(
    () => households.find((h) => String(h.id) === String(activeId)) || null,
    [households, activeId]
  );

  // Whether this household is one person. Everything about sharing — who paid,
  // mine versus ours, the person filters — is machinery that means nothing
  // alone, and hiding it is most of what "solo" is.
  //
  // Unknown counts as NOT solo. When the list has not loaded, hiding features
  // from a couple who use them is a worse mistake than showing a person alone
  // something they can ignore.
  const isSolo = useMemo(() => (active ? (active.memberCount ?? 2) <= 1 : false), [active]);

  const value = useMemo(
    () => ({
      households,
      active,
      activeId,
      isSolo,
      loaded,
      requests,
      minted,
      lost,
      approved,
      switchTo,
      create,
      join,
      withdraw,
      makeInvite,
      cancelInvite,
      leave,
      clearLost,
      clearApproved,
      refresh: reload,
    }),
    [households, active, activeId, isSolo, loaded, requests, minted, lost, approved, switchTo, create, join, withdraw, makeInvite, cancelInvite, leave, clearLost, clearApproved, reload]
  );

  return <HouseholdContext.Provider value={value}>{children}</HouseholdContext.Provider>;
}

export function useHouseholds() {
  const ctx = useContext(HouseholdContext);
  if (!ctx) throw new Error('useHouseholds must be used within HouseholdProvider');
  return ctx;
}
