import AsyncStorage from '@react-native-async-storage/async-storage';
import client from './client';
import { getActiveHouseholdId } from './activeHousehold';
import {
  readMemory,
  writeMemory,
  dropMemory,
  FRESH_MS,
  currentGeneration,
  readInflight,
  trackInflight,
} from './memoryCache';

// How long a read may take before it counts as having no answer. Axios waits
// forever by default, so a request lost on a bad connection left its screen on
// a skeleton until the app was closed. After this the read falls back to the
// last good copy like any other read that got no response. Reads only: a write
// that timed out may still have landed, and sending it again would double it.
export const READ_TIMEOUT_MS = 20000;

// A GET that remembers its last good answer.
//
// The offline queue keeps writes safe, but reading was still all-or-nothing:
// with no connection a screen had nothing to show and rendered empty, which
// looks broken rather than offline. Every response that arrives is kept, and
// when a request cannot reach the server the last one is served instead,
// flagged as stale so the screen can say how old it is.
//
// Only a request that gets NO response falls back. A 401 or a 404 is the
// server answering, and answering an error with old data would be a lie.

const PREFIX = 'cache_v1:';

// The household is part of the key. Without it, switching from one household
// to another would serve the previous one's figures from the cache until the
// network answered — the same URL, a different household, the same key.
//
// `noHousehold` is for what is about the person and not a household.
function keyFor(url, { params, noHousehold } = {}) {
  const suffix = params ? JSON.stringify(params) : '';
  const household = (!noHousehold && getActiveHouseholdId()) || 'none';
  return `${PREFIX}${household}:${url}${suffix}`;
}

// What we already know, right now, without waiting for anything. A screen can
// render its first frame from this instead of a skeleton.
export function peekCache(url, params) {
  const hit = readMemory(keyFor(url, { params }));
  return hit ? hit.data : null;
}

export async function cachedGet(url, config) {
  const key = keyFor(url, config);

  // Young enough to answer with. No request, no skeleton, no wait. Writes
  // clear this cache wholesale, so the only thing this can be behind is a
  // change made on somebody else's phone in the last few seconds.
  const hit = readMemory(key);
  if (hit && Date.now() - hit.at < FRESH_MS) {
    return { data: hit.data, stale: false, at: hit.at, fromMemory: true };
  }

  const pending = readInflight(key);
  if (pending) return pending;
  return trackInflight(key, fetchAndRemember(key, url, config));
}

// The same, but always asked: for what somebody else changes and this person
// came to look at — who is waiting to be let in, who is still a member.
export function freshGet(url, config) {
  return fetchAndRemember(keyFor(url, config), url, config);
}

// The copy kept on the phone, without asking anybody. Null when there is none.
export async function lastCopy(url, config) {
  try {
    return JSON.parse(await AsyncStorage.getItem(keyFor(url, config)))?.data ?? null;
  } catch {
    return null;
  }
}

async function fetchAndRemember(key, url, config) {
  const startedIn = currentGeneration();
  try {
    const res = await client.get(url, { timeout: READ_TIMEOUT_MS, ...config });
    // Something was written while this was on its way, so this answer may be
    // from before it. It is still the best thing to show the screen that
    // asked, but it must not be kept as if it were current.
    if (currentGeneration() === startedIn) {
      writeMemory(key, res.data);
      // Written without awaiting: a slow disk must not delay the screen, and
      // a failed write only costs this one entry.
      AsyncStorage.setItem(key, JSON.stringify({ at: Date.now(), data: res.data })).catch(() => {});
    }
    return { data: res.data, stale: false, at: Date.now() };
  } catch (err) {
    if (err.response) throw err;
    const raw = await AsyncStorage.getItem(key).catch(() => null);
    if (!raw) throw err;
    try {
      const cached = JSON.parse(raw);
      // Kept for the next screen's first frame, but dated "never": however
      // recent the disk copy, it came from a failed read, and the next read
      // must try the network again and say so if it fails.
      if (currentGeneration() === startedIn) writeMemory(key, cached.data, 0);
      return { data: cached.data, stale: true, at: cached.at };
    } catch (parseErr) {
      throw err;
    }
  }
}

// What was kept of one household, once the person is no longer in it.
export async function forgetHousehold(id) {
  dropMemory();
  try {
    const keys = await AsyncStorage.getAllKeys();
    const its = keys.filter((k) => k.startsWith(`${PREFIX}${id}:`));
    if (its.length) await AsyncStorage.multiRemove(its);
  } catch (err) {
    // Nothing to do about it, and it must not get in the way of moving on.
  }
}

// Two people share a phone during testing, and one account's data must never
// surface under the other's. Clearing on logout is the simplest guarantee.
export async function clearOfflineCache() {
  // Memory first, and outside the try: the disk sweep can fail, and leaving
  // one account's figures in memory for the next person to sign in is the one
  // outcome that must not be possible.
  dropMemory();
  try {
    const keys = await AsyncStorage.getAllKeys();
    const ours = keys.filter((k) => k.startsWith(PREFIX));
    if (ours.length) await AsyncStorage.multiRemove(ours);
  } catch (err) {
    // Nothing to do about it, and it must not block signing out.
  }
}
