import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { peekHistory, loadHistory } from './history';
import { peekCache } from './cachedGet';
import { useHouseholds } from '../context/HouseholdContext';
import { useOnDataEvent, applyDataEvent } from '../context/DataEventsContext';
import { useOnQueueFlushed } from '../context/OfflineQueueContext';

// Which list a saved record belongs in.
const KIND_OF_EVENT = { expense: 'expenses', income: 'income', savings: 'savings' };

function seed(kinds) {
  const lists = {};
  for (const kind of kinds) lists[kind] = peekHistory(kind);
  return lists;
}

// A record straight back from a save names its owner by id only — the server
// does not fill the name in on a write. The name is what every per-person
// figure is keyed by, so it is looked up in the member list the app already
// holds, and the record counts for its person from the moment it is saved.
function withOwnerName(entity) {
  if (!entity || !entity.owner || typeof entity.owner === 'object') return entity;
  const users = peekCache('/auth/users')?.users || [];
  const match = users.find((u) => String(u._id) === String(entity.owner));
  return match ? { ...entity, owner: { _id: match._id, name: match.name } } : entity;
}

// The money lists a screen draws from, kept current.
//
// - The first frame comes from memory, so a screen that has been visited — or
//   whose lists another screen has read — opens on its figures, not a skeleton.
// - Focusing the screen refreshes them; a refresh the cache can answer costs
//   nothing.
// - A record saved anywhere in the app is merged in at once, then the lists
//   are read again behind it to settle anything the merge could not know.
// - A household switch starts again from that household's own copy.
//
// Returns { lists, failed, staleAt, reload }. A list is null until it has been
// read at least once; `failed[kind]` is set only when it could not be read
// from anywhere, which is different from it being empty.
export default function useHistory(kinds) {
  const { activeId } = useHouseholds();
  const kindsKey = kinds.join(',');
  const [lists, setLists] = useState(() => seed(kinds));
  const [failed, setFailed] = useState({});
  const [staleAt, setStaleAt] = useState(null);

  // Only the newest read may write. Two reads can be in the air at once — a
  // focus and a save land together — and they come back in whatever order
  // the network likes. Without this the older answer could land last and put
  // back the figures from before the save.
  const seq = useRef(0);

  const reload = useCallback(async () => {
    const mine = ++seq.current;
    const wanted = kindsKey.split(',');
    const results = await Promise.allSettled(wanted.map((kind) => loadHistory(kind)));
    if (mine !== seq.current) return;

    const arrived = {};
    const nextFailed = {};
    let oldest = null;
    wanted.forEach((kind, i) => {
      const r = results[i];
      if (r.status === 'fulfilled') {
        arrived[kind] = r.value.list;
        if (r.value.stale && (oldest == null || r.value.at < oldest)) oldest = r.value.at;
      } else {
        console.log(`Failed to load ${kind}:`, r.reason?.message);
        nextFailed[kind] = true;
      }
    });
    setLists((prev) => ({ ...prev, ...arrived }));
    setFailed(nextFailed);
    setStaleAt(oldest);
  }, [kindsKey]);

  // Another household's lists are another household's money. Whatever this
  // one already knows is shown at once; the rest is read.
  const firstRun = useRef(true);
  useEffect(() => {
    if (firstRun.current) {
      firstRun.current = false;
      return;
    }
    seq.current += 1;
    setLists(seed(kindsKey.split(',')));
    setFailed({});
    setStaleAt(null);
    reload();
  }, [activeId, kindsKey, reload]);

  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload])
  );

  useOnQueueFlushed(() => reload());

  useOnDataEvent((event) => {
    const kind = KIND_OF_EVENT[event.kind];
    if (!kind || !kindsKey.split(',').includes(kind)) return;
    const entity = withOwnerName(event.entity);
    setLists((prev) => ({ ...prev, [kind]: applyDataEvent(prev[kind] || [], { ...event, entity }) }));
    reload();
  });

  return { lists, failed, staleAt, reload };
}
