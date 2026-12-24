import { dayOf } from './money';
import { matches } from './search';

// Money's one list: spending, income and savings together, by day.
//
// With no search it stays inside the month on screen; a search looks through
// everything, because you search exactly when you do not know which month the
// thing is in. Savings is the third kind rather than a screen of its own, so a
// deposit shows up where the day's money does.
//
// A day's total is income less spending. A deposit moves money from one pocket
// to another rather than out of the household, so it is listed but not summed.
export function buildFeed(lists, { kind, currency, ownerName, from, to, query }) {
  const q = (query || '').trim();
  const take = (k) => kind === 'all' || kind === k;
  const rows = [];
  if (take('expense')) {
    for (const e of lists.expenses || []) {
      rows.push({ id: e._id, type: 'expense', title: e.category, subtitle: e.description, raw: e });
    }
  }
  if (take('income')) {
    for (const e of lists.income || []) rows.push({ id: e._id, type: 'income', title: null, subtitle: e.description, raw: e });
  }
  if (take('savings')) {
    for (const e of lists.savings || []) rows.push({ id: e._id, type: 'savings', title: null, subtitle: e.description, raw: e });
  }

  const days = new Map();
  for (const r of rows) {
    const e = r.raw;
    if (e.currency !== currency) continue;
    const owner = e.owner?.name;
    if (ownerName && owner !== ownerName) continue;
    const date = dayOf(e);
    if (!q && (date < from || date > to)) continue;
    if (q && !matches(q, [r.title, r.subtitle, owner, e.amount, e.currency])) continue;
    if (!days.has(date)) days.set(date, { date, total: 0, data: [] });
    const day = days.get(date);
    day.data.push({ ...r, date, owner, amount: e.amount, currency: e.currency });
    // Still waiting for a connection: shown, but no sum counts it before the
    // server has it, here or in the month above.
    if (e.pending) continue;
    if (r.type === 'income') day.total += e.amount;
    else if (r.type === 'expense') day.total -= e.amount;
  }
  const byTime = (a, b) => (a.raw.date < b.raw.date ? 1 : a.raw.date > b.raw.date ? -1 : 0);
  return [...days.values()]
    .sort((a, b) => (a.date < b.date ? 1 : -1))
    .map((d) => ({ ...d, data: d.data.sort(byTime) }));
}
