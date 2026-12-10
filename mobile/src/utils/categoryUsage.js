// How a household actually uses its categories, read from the expense history
// the phone already holds (the same list Money draws from). Nothing is stored
// for it and the server is not asked anything new.

const DAY = 24 * 60 * 60 * 1000;

function nameOf(c) {
  return typeof c === 'string' ? c : c?.name;
}

// The household's categories, most used first: how many expenses each had in
// the last `days` days, by either person. Ties, and the ones not used at all,
// keep the household's own order, so a new household sees its list as it
// wrote it and nothing moves for no reason.
export function rankCategories(categories, expenses, now = new Date(), days = 90) {
  const since = now.getTime() - days * DAY;
  const counts = new Map();
  for (const e of expenses || []) {
    const at = new Date(e.date).getTime();
    if (!(at >= since)) continue;
    counts.set(e.category, (counts.get(e.category) || 0) + 1);
  }
  return (categories || [])
    .map(nameOf)
    .filter(Boolean)
    .map((name, index) => ({ name, index, count: counts.get(name) || 0 }))
    .sort((a, b) => b.count - a.count || a.index - b.index)
    .map((x) => x.name);
}

// What fits on the form: eight cells. When there are more categories than
// that, seven are shown and the eighth opens the rest. The chosen one is always
// among those shown — picked from the full list it takes the seventh place —
// so the form never says "24 more" with the answer hidden behind it.
export const GRID_CELLS = 8;

export function visibleCategories(ranked, selected, cells = GRID_CELLS) {
  if (ranked.length <= cells) return { shown: ranked, more: 0 };
  const slots = cells - 1;
  const shown = ranked.slice(0, slots);
  if (selected && !shown.includes(selected) && ranked.includes(selected)) shown[slots - 1] = selected;
  return { shown, more: ranked.length - slots };
}

// What this category has had this month and last, in one currency: the figure
// the receipt prints beside it. `date` is the expense's own day, so an expense
// entered for last month is measured against last month. The expense being
// edited is left out, or it would count twice.
export function categoryMonth(expenses, { category, currency, date, excludeId }) {
  const [y, m] = String(date).slice(0, 7).split('-').map(Number);
  const month = `${y}-${String(m).padStart(2, '0')}`;
  const py = m === 1 ? y - 1 : y;
  const pm = m === 1 ? 12 : m - 1;
  const previous = `${py}-${String(pm).padStart(2, '0')}`;
  let current = 0;
  let last = 0;
  for (const e of expenses || []) {
    if (e.category !== category || (e.currency || 'RSD') !== currency) continue;
    if (excludeId && e._id === excludeId) continue;
    const key = String(e.date).slice(0, 7);
    if (key === month) current += Number(e.amount) || 0;
    else if (key === previous) last += Number(e.amount) || 0;
  }
  return { current, last };
}
