import { plainText } from './categoryIcon';

// What a list has had before, for the suggestions under the quick-add bar:
// type "Mle" in the groceries and "Mleveno meso 6×" is one tap away.
//
// Kept on the phone, per list, and built from every item the phone sees in
// that list — added here or by the other person — so the two phones end up
// offering much the same without the server keeping anything new. "6×" is
// how many times the thing has been put on the list: a new item of that name,
// or a bought one brought back.

const MAX_SEEN = 600;

export function keyOf(title) {
  return plainText(title).trim().replace(/\s+/g, ' ');
}

export function emptyHistory() {
  return { entries: {}, seen: {} };
}

export function recordSeen(history, items, now) {
  let entries = history.entries;
  let seen = history.seen;
  let changed = false;

  for (const item of items) {
    const key = keyOf(item.title);
    if (!key) continue;
    const id = String(item._id);
    const before = seen[id];
    const counts = before === undefined || (before === true && !item.purchased);
    const previous = entries[key];
    const next = {
      title: item.title,
      notes: item.notes || '',
      link: item.link || '',
      price: item.price ?? null,
      currency: item.currency ?? null,
      count: (previous?.count || 0) + (counts ? 1 : 0),
      lastAt: counts ? now.toISOString() : previous?.lastAt || now.toISOString(),
    };
    const entryChanged =
      !previous || Object.keys(next).some((field) => next[field] !== previous[field]);
    if (entryChanged) {
      if (entries === history.entries) entries = { ...entries };
      entries[key] = next;
      changed = true;
    }
    if (before !== !!item.purchased) {
      if (seen === history.seen) seen = { ...seen };
      // Re-inserted so the most recently seen ids are the last to be dropped.
      delete seen[id];
      seen[id] = !!item.purchased;
      changed = true;
    }
  }

  if (!changed) return history;
  const ids = Object.keys(seen);
  if (ids.length > MAX_SEEN) {
    const kept = {};
    for (const id of ids.slice(ids.length - MAX_SEEN)) kept[id] = seen[id];
    seen = kept;
  }
  return { entries, seen };
}

export function suggest(history, query, openItems, limit = 3) {
  const q = keyOf(query);
  if (q.length < 2) return [];
  const onList = new Set(openItems.filter((i) => !i.purchased).map((i) => keyOf(i.title)));
  return Object.entries(history.entries)
    .filter(([key]) => !onList.has(key) && (key.startsWith(q) || key.split(' ').some((w) => w.startsWith(q))))
    .map(([, entry]) => entry)
    .sort((a, b) => b.count - a.count || String(b.lastAt).localeCompare(String(a.lastAt)))
    .slice(0, limit)
    .map(({ title, count, notes, link, price, currency }) => ({ title, count, notes, link, price, currency }));
}

// Picking "Jaja" when a bought "Jaja" is still in the list brings that one
// back, with its note, instead of making a second.
export function restoreTarget(suggestion, listItems) {
  const key = keyOf(suggestion.title);
  return listItems.find((i) => i.purchased && keyOf(i.title) === key) || null;
}

// Enter after a bare name does what tapping the suggestion does. With a
// price, a link or a reminder typed, it is a new thing and is added as one.
export function restoreOnSubmit(parsed, reminder, listItems) {
  if (parsed.price != null || parsed.link || reminder) return null;
  return restoreTarget({ title: parsed.title }, listItems);
}
