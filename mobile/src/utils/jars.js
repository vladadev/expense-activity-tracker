import { dayOf, signedAmount } from './money';

// Savings as jars: one per person, and one the household shares.
//
// A savings entry is either personal, and then its owner's, or together. The
// jars are worked out here from the one savings list Money has already read,
// so they open on their figures with no read of their own.

export function jarKeyOf(entry) {
  if (entry.type === 'together') return 'together';
  const owner = entry.owner;
  return `p:${owner && typeof owner === 'object' ? owner._id : owner}`;
}

// Every member gets a jar, even an empty one: an empty jar says "nothing saved
// yet", a missing one would read as hidden. Someone who has left keeps theirs
// while their entries do. The shared jar is always there for two or more; for
// one person alone it appears only once something has been put in it.
//
// `share` is how full the jar is drawn: its balance against the largest one.
export function buildJars(entries, members, currency, monthFrom, monthTo) {
  const jars = new Map();
  for (const m of members || []) jars.set(`p:${m._id}`, { key: `p:${m._id}`, userId: m._id, name: m.name, amount: 0, month: 0, count: 0 });
  const together = { key: 'together', userId: null, name: null, amount: 0, month: 0, count: 0 };

  for (const e of entries || []) {
    const key = jarKeyOf(e);
    let jar = key === 'together' ? together : jars.get(key);
    if (!jar) {
      jar = { key, userId: e.owner?._id || null, name: e.owner?.name || null, amount: 0, month: 0, count: 0 };
      jars.set(key, jar);
    }
    jar.count += 1;
    if (e.currency !== currency) continue;
    const v = signedAmount('savings', e);
    jar.amount += v;
    const d = dayOf(e);
    if (d >= monthFrom && d <= monthTo) jar.month += v;
  }

  const list = [...jars.values()];
  if ((members || []).length > 1 || together.count > 0) list.push(together);
  const top = Math.max(0, ...list.map((j) => j.amount));
  // eslint-disable-next-line no-unused-vars
  return list.map(({ count, ...j }) => ({ ...j, share: top > 0 ? Math.max(0, j.amount) / top : 0 }));
}

export function jarHistory(entries, key) {
  return (entries || [])
    .filter((e) => jarKeyOf(e) === key)
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

// What "like last time" fills in: the latest amount moved the same way, in
// the same jar and currency.
export function lastAmount(entries, key, direction, currency) {
  const hit = jarHistory(entries, key).find((e) => e.direction === direction && e.currency === currency);
  return hit ? hit.amount : null;
}

const ROUND = { RSD: [1000, 5000, 10000], EUR: [50, 100, 500], USD: [50, 100, 500] };

// Two round sums beside "like last time", never the same figure twice.
export function quickAmounts(currency, last) {
  return (ROUND[currency] || ROUND.EUR).filter((v) => v !== last).slice(0, 2);
}
