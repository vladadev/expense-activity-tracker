// What the app already knows, for as long as the app is open.
//
// The disk cache underneath this one exists so a screen has something to show
// with no connection. It was never a speed cache: every read went to the
// network first and the disk copy was only ever reached for when the request
// failed. So walking around the app — Money, Analysis, back to Money — paid a
// full round trip each time for figures that had not changed in ten seconds,
// and every one of those trips showed a skeleton on the way.
//
// This holds the last answer in memory and hands it straight back while it is
// young. Nothing here survives the app closing; it is not storage, it is the
// difference between "I already know this" and "let me go and ask".

const mem = new Map();

// Requests that have gone out and not come back, by key. Two screens asking
// for the same thing at once — Home and Money both read the income list, and
// three providers read the member list as the app opens — share one request
// instead of paying for it twice.
const inflight = new Map();

// Bumped by every drop. A read that went out before a write and comes back
// after it carries the figures from before the write, and storing those would
// put the old total back as if it were fresh — for the next 45 seconds every
// screen would be told the change had not happened. A read only stores its
// answer if the generation it started in is still the current one.
let generation = 0;

// How long an answer counts as current. Short enough that a figure changed on
// the other phone shows up on the next screen you open, long enough that
// moving around the app costs nothing. Any write clears the whole cache
// anyway, so this only governs changes made somewhere else.
export const FRESH_MS = 45000;

export function readMemory(key) {
  return mem.get(key) || null;
}

// `at` is when the data was known to be current. A copy brought up from the
// disk while offline is stored as 0, so it is served for a quick first frame
// but never counted as fresh — otherwise the next 45 seconds of reads would
// hand back an old copy without a stale notice, and without trying the
// network that may well have come back.
export function writeMemory(key, data, at = Date.now()) {
  mem.set(key, { at, data });
}

export function currentGeneration() {
  return generation;
}

export function readInflight(key) {
  return inflight.get(key) || null;
}

// The entry is removed when the request settles, and only if it is still the
// one that was put there — a drop in between may already have replaced it.
export function trackInflight(key, promise) {
  inflight.set(key, promise);
  const clear = () => {
    if (inflight.get(key) === promise) inflight.delete(key);
  };
  promise.then(clear, clear);
  return promise;
}

// Anything that changes data on the server makes every answer here suspect —
// a new expense moves a month total, a category rename moves a breakdown — and
// working out which keys a given write touched is the kind of bookkeeping that
// is wrong six months later. Dropping all of it costs one round trip on the
// next screen and cannot be wrong.
//
// Requests still in flight are forgotten too, so a read made after the write
// cannot join one that set out before it.
export function dropMemory() {
  mem.clear();
  inflight.clear();
  generation += 1;
}

export function memorySize() {
  return mem.size;
}
