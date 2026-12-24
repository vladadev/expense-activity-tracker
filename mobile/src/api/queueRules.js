// What may wait for a connection, and what happens to it while it does. Rules
// only, no state: OfflineQueueContext keeps the queue itself.

import { uuid } from 'expo-modules-core';

// Records, and nothing else. A list of what may wait rather than of what may
// not, so that a route added next year is not queued by accident: a password
// change once was, and sat on the phone in plain text until it was sent.
const RECORDS = /^\/(expenses|income|savings|events|categories|wishlist)(\/|$)/;
const WRITES = ['post', 'put', 'delete'];

export function mayWait(config) {
  return WRITES.includes((config?.method || '').toLowerCase()) && RECORDS.test(config?.url || '');
}

export const KEY_HEADER = 'Idempotency-Key';

// The number a write is sent under, the same one every time it is sent, so
// that the server can tell a repeat from a second entry. Random from Android
// itself. Without it a write must still go out, only unprotected.
export function newKey() {
  try {
    return uuid.v4();
  } catch {
    return null;
  }
}

// Seven days. The server remembers a key for eight, so nothing is ever sent
// again after the server has forgotten that it already has it.
export const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export const isExpired = (entry, now = Date.now()) => now - (entry.queuedAt || 0) > MAX_AGE_MS;

// Answers that are about this moment and not about the entry: the session has
// ended, too many requests, still working on it, the server is unwell.
const LATER = [401, 408, 425, 429];

export function isLater(status) {
  return LATER.includes(status) || status >= 500;
}

// After these there is no point in trying the next entry either.
export const endsThePass = (status) => status === 401 || status === 429;

// Where an account's entries are kept on the phone.
export const QUEUE_PREFIX = 'offline_queue_v2:';
export const queueKey = (userId) => `${QUEUE_PREFIX}${userId}`;

const FIRST_PAUSE_MS = 15 * 1000;
const LONGEST_PAUSE_MS = 15 * 60 * 1000;

export function pauseAfter(failures) {
  return Math.min(FIRST_PAUSE_MS * 2 ** Math.max(0, failures - 1), LONGEST_PAUSE_MS);
}
