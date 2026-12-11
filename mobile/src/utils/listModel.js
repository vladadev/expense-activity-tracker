import { leadingCurrency } from './money';

// The redesigned Lists tab as plain data.
//
// A "list" is a root wishlist/todo Category; its "sections" are the child
// categories the old screens called subfolders. The server already stops
// nesting at two levels, so a child is always a section and nothing deeper
// exists. Items point at either the list itself or one of its sections.
//
// Everything here is pure so the screens only draw: what the home row says,
// what an open list shows, what is coming up on To-Do, where the bar adds.

const same = (a, b) => String(a ?? null) === String(b ?? null);
const byOrder = (a, b) => (a.order ?? 0) - (b.order ?? 0);

export function childrenOf(categories, listId) {
  return categories.filter((c) => same(c.parent, listId)).sort(byOrder);
}

export function subtreeIds(categories, listId) {
  return [String(listId), ...childrenOf(categories, listId).map((c) => String(c._id))];
}

// A list made while offline carries a placeholder id ("temp-cat-1") until
// the server answers with the real one. Whatever was pointing at it — the
// open screen, the bar's target — keeps its name and parent, and finds it
// again by those. A real id that has gone means the list was deleted.
export function findCategory(categories, ref) {
  if (!ref) return null;
  const byId = categories.find((c) => same(c._id, ref.id));
  if (byId) return byId;
  if (!String(ref.id ?? '').startsWith('temp-')) return null;
  return categories.find((c) => c.name === ref.name && same(c.parent, ref.parent)) || null;
}

export function sortOpen(items, sortBy) {
  const list = [...items];
  if (sortBy === 'price') {
    return list.sort((a, b) => {
      const pa = a.price ?? -1;
      const pb = b.price ?? -1;
      return pb - pa || byOrder(a, b);
    });
  }
  return list.sort(byOrder);
}

// Wish-list prices are estimates in whatever currency the shop used. The sum
// is of the currency most of them are in; the rest are left out rather than
// converted at a rate the app does not have. On a tie, or whenever any item is
// in it, the app's own currency is the one summed.
export function sumOf(items, preferred) {
  const priced = items.filter((i) => !i.purchased && i.price != null && i.currency);
  if (priced.length === 0) return null;
  const currency = leadingCurrency([priced], preferred);
  const amount = priced.filter((i) => i.currency === currency).reduce((total, i) => total + Number(i.price), 0);
  return { amount, currency };
}

function itemsIn(categoryId, items) {
  return items.filter((i) => same(i.category, categoryId));
}

export function sectionsOf(list, categories, items, sortBy = 'manual', preferred) {
  const parts = [{ category: list, name: null }, ...childrenOf(categories, list._id).map((c) => ({ category: c, name: c.name }))];
  return parts.map(({ category, name }) => {
    const open = sortOpen(itemsIn(category._id, items).filter((i) => !i.purchased), sortBy);
    return { id: String(category._id), name, open, count: open.length, sum: sumOf(open, preferred) };
  });
}

export function boughtOf(list, categories, items) {
  const ids = new Set(subtreeIds(categories, list._id));
  return items
    .filter((i) => i.purchased && ids.has(String(i.category)))
    .sort((a, b) => new Date(b.purchasedAt || 0) - new Date(a.purchasedAt || 0));
}

export function listSummary(list, categories, items, { previewCount = 3, preferred } = {}) {
  const ids = new Set(subtreeIds(categories, list._id));
  const all = items.filter((i) => ids.has(String(i.category)));
  const done = all.filter((i) => i.purchased).length;
  const openInOrder = sectionsOf(list, categories, items, 'manual', preferred).flatMap((s) => s.open);
  const total = all.length;
  return {
    open: openInOrder.length,
    done,
    total,
    sum: sumOf(openInOrder, preferred),
    preview: openInOrder.slice(0, previewCount).map((i) => i.title),
    more: Math.max(0, openInOrder.length - previewCount),
    progress: total ? done / total : 0,
  };
}

// A list where everything has been bought steps out of the way, without being
// deleted; an empty one stays, because it was most likely just made.
export function homeGroups(lists, categories, items) {
  const active = [];
  const finished = [];
  for (const list of lists) {
    const { open, total } = listSummary(list, categories, items, { previewCount: 0 });
    (total > 0 && open === 0 ? finished : active).push(list);
  }
  return { active, finished };
}

// "Uskoro" on To-Do: every open task with a reminder, from every list.
// Urgent is today or already late.
export function soonTasks(todoCategories, items, now) {
  const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const lists = todoCategories.filter((c) => !c.parent);
  const listOf = (categoryId) => {
    const category = todoCategories.find((c) => same(c._id, categoryId));
    if (!category) return null;
    return category.parent ? lists.find((l) => same(l._id, category.parent)) || null : category;
  };
  return items
    .filter((i) => !i.purchased && i.reminderEnabled && i.reminderAt && listOf(i.category))
    .sort((a, b) => new Date(a.reminderAt) - new Date(b.reminderAt))
    .map((i) => ({ item: i, listName: listOf(i.category).name, urgent: new Date(i.reminderAt) < endOfToday }));
}

// Where the bar adds: a list, or a section of it. The names travel with the
// ids so a target set while offline still finds its list afterwards.
export function resolveTarget(categories, target) {
  if (!target) return null;
  const list = findCategory(categories, { id: target.listId, name: target.listName, parent: null });
  if (!list) return null;
  if (!target.sectionId) return { list, section: null };
  const section = findCategory(categories, { id: target.sectionId, name: target.sectionName, parent: list._id });
  return { list, section: section && same(section.parent, list._id) ? section : null };
}

export function targetLabel(categories, target) {
  const resolved = resolveTarget(categories, target);
  if (!resolved) return [target?.listName, target?.sectionName].filter(Boolean).join(' · ');
  return resolved.section ? `${resolved.list.name} · ${resolved.section.name}` : resolved.list.name;
}

// The Target a list (and maybe one of its sections) is, as the bar and the
// picker pass it around and the phone remembers it.
export function targetOf(list, section = null) {
  return {
    listId: list._id,
    sectionId: section ? section._id : null,
    listName: list.name,
    sectionName: section ? section.name : null,
  };
}

// Where the bar adds to: what was chosen last while it still exists — a list
// whose section went keeps the list — otherwise the first list.
export function pickTarget(categories, lists, saved) {
  const resolved = resolveTarget(categories, saved);
  if (resolved) return targetOf(resolved.list, resolved.section);
  return lists.length ? targetOf(lists[0]) : null;
}

// A list or section made offline wears a stand-in id until the server answers.
export function isPendingId(id) {
  return id != null && String(id).startsWith('temp-');
}
