// What may wait for a connection, and what happens to it while it does. Rules
// only, no state: OfflineQueueContext keeps the queue itself.

// Records, and nothing else. A list of what may wait rather than of what may
// not, so that a route added next year is not queued by accident: a password
// change once was, and sat on the phone in plain text until it was sent.
const RECORDS = /^\/(expenses|income|savings|events|categories|wishlist)(\/|$)/;
const WRITES = ['post', 'put', 'delete'];

export function mayWait(config) {
  return WRITES.includes((config?.method || '').toLowerCase()) && RECORDS.test(config?.url || '');
}
