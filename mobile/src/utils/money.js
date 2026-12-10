// The arithmetic behind Money, Analysis and Savings, in one place.
//
// All three used to ask the server for their figures one period at a time:
// Analysis sent a request for every month, every year and every data type you
// tapped, and Money downloaded the whole expense history twice on every visit
// — once as a list, once inside an all-time summary. Each tap waited a round
// trip, and while it waited the screen had nothing it could draw.
//
// They read three lists now — every expense, every income entry, every savings
// entry — and work out any period from those. The lists are shared through the
// cache, so a figure Money has read is one Analysis already knows, and moving
// between months, years and data types costs nothing at all.
//
// The rules below copy the server's own, so the numbers are the ones it would
// have sent: a record belongs to the day in the first ten characters of its
// date, which the server stores at midnight UTC of the day it was entered for.

// A local date as YYYY-MM-DD. Not toISOString(): that converts to UTC first,
// which east of Greenwich moves the window a day back, and "July" would run
// from 30 June to 30 July and lose the 31st.
export function localDateString(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function monthRange(offset = 0, now = new Date()) {
  const from = new Date(now.getFullYear(), now.getMonth() + offset, 1);
  const to = new Date(now.getFullYear(), now.getMonth() + offset + 1, 0);
  return { from: localDateString(from), to: localDateString(to) };
}

export function yearRange(offset = 0, now = new Date()) {
  const year = now.getFullYear() + offset;
  return { from: `${year}-01-01`, to: `${year}-12-31` };
}

// The stretch of the period before that is fair to set beside this one.
//
// A finished period is compared with the whole one before it. One still
// running is compared with the one before up to the same day: on 10 December,
// with 1–10 November rather than all of November. Set against a whole month,
// every month opened looking like a saving ("76% less than last month" on the
// 9th), and the figure was true of nothing.
//
// `partial` says whether the stretch stops short of the period's end, so the
// sentence can say up to when.
export function comparableRange(mode, offset = 0, now = new Date()) {
  const prev = mode === 'month' ? monthRange(offset - 1, now) : yearRange(offset - 1, now);
  if (offset !== 0) return { ...prev, partial: false };
  let year = now.getFullYear();
  let month = now.getMonth() - (mode === 'month' ? 1 : 0);
  if (mode === 'year') year -= 1;
  // The same day, or the last one the shorter month has: 31 March sets
  // against 28 February, 29 February against 28 February the year before.
  const day = Math.min(now.getDate(), new Date(year, month + 1, 0).getDate());
  const to = localDateString(new Date(year, month, day));
  return { from: prev.from, to, partial: to < prev.to };
}

// The day a record belongs to.
export function dayOf(record) {
  return String(record?.date || '').slice(0, 10);
}

export function inRange(list, from, to) {
  if (!list) return [];
  return list.filter((r) => {
    const d = dayOf(r);
    return d >= from && d <= to;
  });
}

// A withdrawal takes money out of savings, so it counts against the total.
export function signedAmount(kind, record) {
  return kind === 'savings' && record.direction === 'withdrawal' ? -record.amount : record.amount;
}

// One figure per currency. Currencies are never added together: a household
// that spends in dinars and in euros has two totals, not one meaningless one.
export function totalsByCurrency(kind, list) {
  const totals = {};
  for (const r of list || []) {
    totals[r.currency] = (totals[r.currency] || 0) + signedAmount(kind, r);
  }
  return totals;
}

// The shape the server's range summary had, built from a list of expenses:
// totals, the personal/together split, by category, and by person.
export function summarizeExpenses(list) {
  const s = {
    total: 0,
    personalTotal: 0,
    togetherTotal: 0,
    byCategory: {},
    byCategoryPersonal: {},
    byCategoryTogether: {},
    byOwner: {},
  };
  for (const e of list || []) {
    s.total += e.amount;
    if (e.type === 'personal') s.personalTotal += e.amount;
    else s.togetherTotal += e.amount;
    s.byCategory[e.category] = (s.byCategory[e.category] || 0) + e.amount;
    const typeCats = e.type === 'personal' ? s.byCategoryPersonal : s.byCategoryTogether;
    typeCats[e.category] = (typeCats[e.category] || 0) + e.amount;
    const name = e.owner?.name || '?';
    if (!s.byOwner[name]) s.byOwner[name] = { total: 0, personal: 0, together: 0 };
    s.byOwner[name].total += e.amount;
    s.byOwner[name][e.type === 'personal' ? 'personal' : 'together'] += e.amount;
  }
  return s;
}

function emptyBucket() {
  return { income: 0, expenses: 0, netSavings: 0 };
}

// What came in, what went out and what was put aside, per currency and per
// person: { byCurrency: { RSD: bucket }, byOwner: { RSD: { Name: bucket } } }.
export function buildBuckets(income, savings, expenses) {
  const byCurrency = {};
  const byOwner = {};
  const ensure = (c) => {
    if (!byCurrency[c]) byCurrency[c] = emptyBucket();
    return byCurrency[c];
  };
  // A record whose owner was not filled in — one that has just been saved and
  // not read back yet — still counts in the household's figure; it is only
  // left out of the per-person one until the refetch names its owner.
  const ensureOwner = (c, name) => {
    if (!name) return emptyBucket();
    if (!byOwner[c]) byOwner[c] = {};
    if (!byOwner[c][name]) byOwner[c][name] = emptyBucket();
    return byOwner[c][name];
  };

  for (const e of income || []) {
    ensure(e.currency).income += e.amount;
    ensureOwner(e.currency, e.owner?.name).income += e.amount;
  }
  for (const s of savings || []) {
    const delta = signedAmount('savings', s);
    ensure(s.currency).netSavings += delta;
    ensureOwner(s.currency, s.owner?.name).netSavings += delta;
  }
  for (const e of expenses || []) {
    ensure(e.currency).expenses += e.amount;
    ensureOwner(e.currency, e.owner?.name).expenses += e.amount;
  }
  return { byCurrency, byOwner };
}

// Savings balances the way the server's summary worked them out: personal
// money per person and currency, shared money per currency.
export function savingsBalances(entries) {
  const personal = {};
  const together = {};
  for (const e of entries || []) {
    const v = signedAmount('savings', e);
    if (e.type === 'personal') {
      const name = e.owner?.name || 'Unknown';
      if (!personal[name]) personal[name] = {};
      personal[name][e.currency] = (personal[name][e.currency] || 0) + v;
    } else {
      together[e.currency] = (together[e.currency] || 0) + v;
    }
  }
  return { personal, together };
}

// Which currency a summary leads with: the one asked for if this period has
// any of it, otherwise the one with the most records in it. Home used to
// take the currency of whichever expense came first and add every other
// currency's amounts into it, so one 100-dollar dinner read as 100 dinars.
export function leadingCurrency(lists, preferred) {
  const counts = {};
  for (const list of lists) {
    for (const r of list || []) counts[r.currency] = (counts[r.currency] || 0) + 1;
  }
  if (counts[preferred]) return preferred;
  const ranked = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  return ranked.length ? ranked[0][0] : preferred;
}
