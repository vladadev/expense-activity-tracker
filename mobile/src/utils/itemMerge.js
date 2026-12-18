// A reload and an add can cross. The add shows the item at once under a
// stand-in id; if the reload's answer was cut before the server saved it, the
// reload used to replace the whole list and the stand-in vanished, and when
// the save then came back there was nothing left to swap it into. The item
// showed up only on the next reload.

const isStandIn = (item) => String(item._id).startsWith('temp-');

// The server's list, plus whatever is on its way there right now. Only the
// saves in flight: one waiting in the offline queue is sent later under a new
// id, and keeping its stand-in then would show the item twice.
export function mergeRefreshed(prev, server, inFlight) {
  const known = new Set(server.map((i) => String(i._id)));
  return [...server, ...prev.filter((i) => isStandIn(i) && inFlight.has(i._id) && !known.has(String(i._id)))];
}

// The saved item in place of its stand-in, or added if a reload dropped the
// stand-in, and never twice.
export function settleAdded(prev, tempId, saved) {
  if (prev.some((i) => i._id === tempId)) return prev.map((i) => (i._id === tempId ? saved : i));
  if (prev.some((i) => String(i._id) === String(saved._id))) return prev;
  return [...prev, saved];
}
