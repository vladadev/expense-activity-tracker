// Bridge between the axios client and the offline queue.
//
// The client cannot import the queue's context directly — the context imports
// the client — so the provider registers itself here at mount and the
// interceptor reaches it through this one indirection.

let queue = null;

// { owner, take(config), answered() }: whose queue it is, a write for it to
// keep, and word that the server can be reached.
export function setOfflineQueue(next) {
  queue = next;
  return () => {
    if (queue === next) queue = null;
  };
}

// Stamped on a request as it leaves, because by the time it fails somebody
// else may be signed in.
export function queueOwner() {
  return queue ? queue.owner : null;
}

// Returns true when the write was taken over by the queue.
export function offerToQueue(config) {
  if (!queue || config.__owner !== queue.owner) return false;
  try {
    return queue.take(config) === true;
  } catch {
    return false;
  }
}

export function serverAnswered() {
  if (queue) queue.answered();
}
