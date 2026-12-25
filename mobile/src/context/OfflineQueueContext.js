import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import client from '../api/client';
import { HOUSEHOLD_HEADER } from '../api/activeHousehold';
import { setOfflineQueue } from '../api/offlineHooks';
import { KEY_HEADER, QUEUE_PREFIX, endsThePass, isExpired, isLater, mayWait, newKey, pauseAfter, queueKey } from '../api/queueRules';
import { whyOf } from '../utils/refused';
import { useAuth } from './AuthContext';

// Writes that could not reach the server, kept until they can.
//
// Losing a change because the phone was in a lift is not acceptable, and
// neither is reverting it under someone who did nothing wrong. A write that
// failed with no response at all has not been refused — it has not been seen.
// So it waits here, the change stays on screen, and it goes out the moment
// there is a connection again.
//
// Each entry belongs to the account and the household it was made in, and is
// sent only there. It is in one of three states: waiting to be sent; refused,
// which means the server said no and the person has to be told what was not
// saved; or unconfirmed, left by a version that did not note the household,
// and never sent until somebody says where it goes.
//
// Detecting the connection is done by trying, not by asking: NetInfo is a
// native module and would mean a new build for every install. "Did a request
// succeed" is the only signal that actually matters anyway, and any request
// in the app that gets an answer sets this one going.

const OLD_KEY = 'offline_queue_v1';

// A queued write gets its own timeout. Without one, a server that accepts the
// connection and then never answers looks identical to having no signal, and
// the entry retries against a request that never resolves.
const QUEUED_TIMEOUT_MS = 15000;

const OfflineQueueContext = createContext(null);

let seq = 0;
const newId = () => `q${Date.now()}-${++seq}`;

async function readList(key) {
  try {
    const list = JSON.parse(await AsyncStorage.getItem(key));
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

// Up to 1.3.0 there was one queue for the whole phone. It noted no household,
// and a password change could end up in it; those are dropped here, the
// records are asked about.
async function takeOldEntries() {
  const old = await readList(OLD_KEY);
  return old
    .filter(mayWait)
    .map((e) => ({ ...e, id: newId(), household: null, key: newKey(), state: 'unconfirmed' }));
}

// Somebody signed out by a password change finds their entries when they sign
// back in, but not for ever: this is money data on a phone they may not hold.
async function dropForgotten(ownKey) {
  const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(QUEUE_PREFIX) && k !== ownKey);
  await Promise.all(
    keys.map(async (key) => {
      const list = await readList(key);
      const young = list.filter((e) => !isExpired(e));
      if (!young.length) await AsyncStorage.removeItem(key);
      else if (young.length < list.length) await AsyncStorage.setItem(key, JSON.stringify(young));
    })
  );
}

export function OfflineQueueProvider({ children }) {
  const { user } = useAuth();
  const owner = user ? String(user.id) : null;

  const [entries, setEntries] = useState([]);
  const entriesRef = useRef(entries);
  // Off once this account has signed out: whatever is still on its way must
  // neither be sent under the next one nor written over what was kept.
  const openRef = useRef(false);
  const loadedRef = useRef(false);
  const flushingRef = useRef(null);
  const failuresRef = useRef(0);
  const silentRef = useRef(false);
  const timerRef = useRef(null);
  const listenersRef = useRef(new Set());

  const change = useCallback(
    (fn) => {
      if (!openRef.current) return;
      entriesRef.current = fn(entriesRef.current);
      setEntries(entriesRef.current);
      // Not before the stored ones have been read, or they would be replaced.
      if (!loadedRef.current) return;
      const saved = entriesRef.current.length
        ? AsyncStorage.setItem(queueKey(owner), JSON.stringify(entriesRef.current))
        : AsyncStorage.removeItem(queueKey(owner));
      saved.catch(() => {});
    },
    [owner]
  );
  const patch = useCallback((id, with_) => change((all) => all.map((e) => (e.id === id ? { ...e, ...with_ } : e))), [change]);
  const discard = useCallback((id) => change((all) => all.filter((e) => e.id !== id)), [change]);
  const discardAll = useCallback(() => change(() => []), [change]);

  const notify = useCallback((count) => {
    for (const fn of listenersRef.current) {
      try {
        fn(count);
      } catch {
        // A listener failing must not stop the flush.
      }
    }
  }, []);

  // One pass over everything that is waiting, in the order it was made.
  const pass = useCallback(async () => {
    let settled = 0;
    let failed = false;
    // A record the server is failing on: later changes to the same one wait
    // behind it, everything else goes on.
    const held = new Set();
    silentRef.current = false;

    for (const { id } of entriesRef.current.filter((e) => e.state === 'waiting')) {
      // Looked up again: it may have been thrown away meanwhile.
      const entry = entriesRef.current.find((e) => e.id === id);
      if (!openRef.current) break;
      if (!entry || held.has(entry.url)) continue;
      if (isExpired(entry)) {
        patch(id, { state: 'refused', status: null, reason: 'expired' });
        settled += 1;
        continue;
      }
      try {
        await client.request({
          method: entry.method,
          url: entry.url,
          data: entry.data ? JSON.parse(entry.data) : undefined,
          params: entry.params || undefined,
          timeout: QUEUED_TIMEOUT_MS,
          headers: { [HOUSEHOLD_HEADER]: entry.household, ...(entry.key ? { [KEY_HEADER]: entry.key } : {}) },
          // Marks it so a second failure cannot re-queue the same write.
          __fromQueue: true,
        });
        discard(id);
        settled += 1;
      } catch (err) {
        const status = err.response?.status;
        if (status && !isLater(status)) {
          patch(id, { state: 'refused', status, reason: err.response.data?.error || null, ...whyOf(err.response.data) });
          settled += 1;
          continue;
        }
        failed = true;
        held.add(entry.url);
        if (!status) silentRef.current = true;
        if (!status || endsThePass(status)) break;
      }
    }
    failuresRef.current = failed ? failuresRef.current + 1 : 0;
    if (settled > 0) notify(settled);
  }, [patch, discard, notify]);

  // Reached through a ref by the timer, which flush itself sets.
  const flushRef = useRef(() => {});
  // Says what is left, in any state, and whether the server was reached. A
  // call during a pass joins it: signing out waits on the answer. If the
  // session ended meanwhile, what is left is not known (null), never zero.
  const flush = useCallback(async () => {
    if (flushingRef.current) return flushingRef.current;
    if (openRef.current && loadedRef.current) {
      clearTimeout(timerRef.current);
      flushingRef.current = pass()
        .finally(() => {
          flushingRef.current = null;
          clearTimeout(timerRef.current);
          if (openRef.current && entriesRef.current.some((e) => e.state === 'waiting')) {
            timerRef.current = setTimeout(() => flushRef.current(), pauseAfter(failuresRef.current));
          }
        })
        .then(() => ({ left: openRef.current ? entriesRef.current.length : null, reached: !silentRef.current }));
      return flushingRef.current;
    }
    return { left: null, reached: false };
  }, [pass]);
  flushRef.current = flush;

  const take = useCallback(
    (config) => {
      const household = config.headers?.[HOUSEHOLD_HEADER] || null;
      change((all) => [
        ...all,
        {
          id: newId(),
          method: config.method.toLowerCase(),
          url: config.url,
          // axios has already serialised the body by this point.
          data: typeof config.data === 'string' ? config.data : JSON.stringify(config.data ?? null),
          params: config.params || null,
          household,
          key: config.headers?.[KEY_HEADER] || newKey(),
          state: household ? 'waiting' : 'unconfirmed',
          queuedAt: Date.now(),
        },
      ]);
      silentRef.current = true;
      if (!flushingRef.current) {
        failuresRef.current = 1;
        clearTimeout(timerRef.current);
        timerRef.current = setTimeout(() => flushRef.current(), pauseAfter(1));
      }
      return true;
    },
    [change]
  );

  useEffect(() => {
    if (!owner) return undefined;
    openRef.current = true;
    const release = setOfflineQueue({
      owner,
      take,
      // Only after silence. While it is the server that is failing, an answer
      // to something else says nothing about these.
      answered: () => {
        if (silentRef.current && !flushingRef.current) flushRef.current();
      },
    });

    (async () => {
      const [stored, old] = await Promise.all([readList(queueKey(owner)), takeOldEntries()]);
      if (!openRef.current) return;
      loadedRef.current = true;
      if (stored.length || old.length || entriesRef.current.length) {
        change((made) => [...old, ...stored, ...made]);
      }
      await AsyncStorage.removeItem(OLD_KEY);
      await dropForgotten(queueKey(owner));
      flushRef.current();
    })().catch(() => {});

    // Back in the foreground is a new chance, whatever came before.
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') flushRef.current();
    });

    return () => {
      openRef.current = false;
      loadedRef.current = false;
      entriesRef.current = [];
      clearTimeout(timerRef.current);
      release();
      sub.remove();
    };
  }, [owner, take, change]);

  // Tries one refused entry again. Only when the person asks for it.
  const retry = useCallback(
    async (id) => {
      patch(id, { state: 'waiting', status: null, reason: null, queuedAt: Date.now() });
      await flush();
    },
    [patch, flush]
  );

  // Says where an entry without a household belongs, which sends it there.
  const confirm = useCallback(
    async (id, household) => {
      patch(id, { state: 'waiting', household: String(household) });
      await flush();
    },
    [patch, flush]
  );

  // Screens subscribe to learn when queued writes were settled, so they can
  // reload and replace whatever they were showing optimistically. A refused
  // one counts: what is on screen was never saved.
  const onFlushed = useCallback((fn) => {
    listenersRef.current.add(fn);
    return () => listenersRef.current.delete(fn);
  }, []);

  const value = useMemo(() => {
    const pending = entries.filter((e) => e.state === 'waiting');
    return {
      pending,
      count: pending.length,
      refused: entries.filter((e) => e.state === 'refused'),
      unconfirmed: entries.filter((e) => e.state === 'unconfirmed'),
      flush,
      retry,
      confirm,
      discard,
      discardAll,
      onFlushed,
    };
  }, [entries, flush, retry, confirm, discard, discardAll, onFlushed]);

  return <OfflineQueueContext.Provider value={value}>{children}</OfflineQueueContext.Provider>;
}

export function useOfflineQueue() {
  const ctx = useContext(OfflineQueueContext);
  if (!ctx) throw new Error('useOfflineQueue must be used within OfflineQueueProvider');
  return ctx;
}

export function useOnQueueFlushed(handler) {
  const { onFlushed } = useOfflineQueue();
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => onFlushed((count) => ref.current(count)), [onFlushed]);
}
