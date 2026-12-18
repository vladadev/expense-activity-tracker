// Carrying an item on an open list: where it lands, and what that changes.
//
// Positions are in the list's own content coordinates, measured when the row
// is picked up: `rows` are the open rows in order ({ id, sectionId, top,
// height }), `heads` the section headings ({ sectionId, top, height, folded }).
// The list's own items sit above the first heading and have none.

const mid = (r) => r.top + r.height / 2;

export function dropTarget({ rows, heads, rootId, carriedId, centerY }) {
  const others = rows.filter((r) => r.id !== carriedId);
  const countIn = (sectionId) => others.filter((r) => r.sectionId === sectionId).length;

  const over = heads.find((h) => centerY >= h.top && centerY < h.top + h.height);
  if (over) return { sectionId: over.sectionId, index: countIn(over.sectionId), onHeader: true };

  let section = null;
  for (const h of heads) if (h.top + h.height <= centerY) section = h;
  // A folded section shows no rows to place it among: it goes to the end, as
  // if it had been let go over the heading.
  if (section?.folded) return { sectionId: section.sectionId, index: countIn(section.sectionId), onHeader: true };

  const sectionId = section ? section.sectionId : rootId;
  const index = others.filter((r) => r.sectionId === sectionId && mid(r) < centerY).length;
  return { sectionId, index, onHeader: false };
}

// What a drop does. 'reorder' and 'move' carry the new order of the section it
// lands in (`ids`); a move also the order left behind, for putting it back.
// Sorted by price, the price decides the place: a reorder is refused
// ('byPrice') and a move only changes the section.
export function carryOutcome(sections, carriedId, target, sortBy = 'manual') {
  const from = sections.find((s) => s.open.some((i) => String(i._id) === String(carriedId)));
  const to = sections.find((s) => s.id === target.sectionId);
  if (!from || !to) return { kind: 'none' };

  const fromIds = from.open.map((i) => String(i._id));
  const fromIndex = fromIds.indexOf(String(carriedId));
  const left = fromIds.filter((id) => id !== String(carriedId));

  if (from.id === to.id) {
    const index = target.onHeader ? left.length : Math.max(0, Math.min(target.index, left.length));
    if (index === fromIndex) return { kind: 'none' };
    if (sortBy === 'price') return { kind: 'byPrice' };
    const ids = [...left];
    ids.splice(index, 0, String(carriedId));
    return { kind: 'reorder', fromSectionId: from.id, toSectionId: to.id, ids };
  }

  if (sortBy === 'price') {
    return { kind: 'move', fromSectionId: from.id, toSectionId: to.id, ids: null, fromIds: null, fromIndex };
  }
  const there = to.open.map((i) => String(i._id)).filter((id) => id !== String(carriedId));
  const index = target.onHeader ? there.length : Math.max(0, Math.min(target.index, there.length));
  const ids = [...there];
  ids.splice(index, 0, String(carriedId));
  return { kind: 'move', fromSectionId: from.id, toSectionId: to.id, ids, fromIds: left, fromIndex };
}

// While it is carried inside its own section, the rows between where it was
// and where it would land step aside by one row: -1 up, +1 down, 0 stay.
// `position` counts with the carried row at `start`; `target` counts without it.
export function shiftInSection(position, start, target) {
  if (position < start) return position >= target ? 1 : 0;
  if (position > start) return position - 1 < target ? -1 : 0;
  return 0;
}

// Where the line goes when it would land among another section's rows: the
// top of the row it lands before, or the bottom of the last one; in an empty
// section just under its heading. Over a heading there is none — the heading
// itself lights up.
export function lineAt({ rows, heads }, target, carriedId) {
  if (target.onHeader) return null;
  const here = rows.filter((r) => r.sectionId === target.sectionId && r.id !== String(carriedId));
  if (target.index < here.length) return here[target.index].top - 1;
  if (here.length > 0) return here[here.length - 1].top + here[here.length - 1].height - 1;
  const head = heads.find((h) => h.sectionId === target.sectionId);
  if (head) return head.top + head.height + 6;
  return heads.length > 0 ? heads[0].top - 4 : 0;
}
