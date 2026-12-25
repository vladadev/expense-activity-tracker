// An entry that has not reached the server, in words a person knows it by.
//
// All the phone has is the request it would send: an address and a body. For
// something new that is everything; for a change it is what was changed; for a
// deletion it is only an id, so a deletion says what kind of thing goes.

import { formatShortDateTime, formatTime } from '../i18n/dateFormat';
import { categoryIcon } from './categoryIcon';
import { whyOf } from './refused';

function bodyOf(entry) {
  try {
    return JSON.parse(entry.data) || {};
  } catch {
    return {};
  }
}

const KINDS = { expenses: 'expense', income: 'income', savings: 'savings', events: 'event', categories: 'category', wishlist: 'item' };
const ICONS = { expense: 'receipt', income: 'arrowDown', savings: 'jar', event: 'calendar', category: 'tag', item: 'basket' };
const LIST_SCOPES = ['wishlist', 'todo'];

export function describeEntry(entry, t) {
  const kind = KINDS[(entry.url || '').split('/')[1]] || 'item';
  const body = bodyOf(entry);
  const out = { icon: ICONS[kind], title: '', amount: null, currency: undefined, sign: '' };

  if (entry.method === 'delete') return { ...out, icon: 'trash', title: t(`unsent.delete.${kind}`) };
  if (/\/reorder$/.test(entry.url)) return { ...out, icon: 'sort', title: t(`unsent.order.${kind}`) };

  if (kind === 'expense' && body.category) out.icon = categoryIcon(body.category) || out.icon;
  if (typeof body.amount === 'number') {
    out.amount = body.amount;
    out.currency = body.currency;
    out.sign = kind === 'expense' || body.direction === 'withdrawal' ? '−' : '+';
  }

  const name = { expense: body.category, event: body.title, item: body.title, category: body.name, income: body.description }[kind];
  if (entry.method === 'put') {
    out.title = t(`unsent.change.${kind}`) + (name ? ` „${name}”` : '');
  } else if (kind === 'savings') {
    out.title = t(body.direction === 'withdrawal' ? 'unsent.new.withdrawal' : 'unsent.new.savings');
  } else if (kind === 'category') {
    out.title = t(LIST_SCOPES.includes(body.scope) ? 'unsent.new.list' : 'unsent.new.category') + (name ? ` „${name}”` : '');
  } else {
    out.title = name || t(`unsent.new.${kind}`);
  }
  return out;
}

const isGone = (entry) => entry.status === 404 && entry.method !== 'post';

export function whyKey(entry) {
  if (entry.reason === 'expired' && !entry.status) return 'unsent.why.expired';
  if (entry.status === 403) return 'unsent.why.forbidden';
  if (isGone(entry)) return 'unsent.why.gone';
  if (whyOf({ code: 'INVALID', why: entry.why })) return `invalid.${entry.why}`;
  return 'unsent.why.refused';
}

// Whether sending it again could end differently. Not for a record that is
// gone, nor for a number the server already knows from another entry (422).
export const canRetry = (entry) => !isGone(entry) && entry.status !== 422;

// What the strip says: the thing that needs the person first.
export function stripState({ count, refused, unconfirmed }) {
  const sub = count > 0 ? { sub: 'unsent.strip.alsoWaiting', subCount: count } : null;
  if (refused.length) return { tone: 'refused', icon: 'alert', title: 'unsent.strip.refused', count: refused.length, sub: 'unsent.strip.seeWhy', subCount: 0, ...sub };
  if (unconfirmed.length) return { tone: 'ask', icon: 'help', title: 'unsent.strip.ask', count: unconfirmed.length, sub: 'unsent.strip.choose', subCount: 0 };
  if (count) return { tone: 'wait', icon: 'cloudOff', title: 'unsent.strip.waiting', count, sub: 'unsent.strip.itself', subCount: count };
  return null;
}

export function whenLabel(at, t, language, now = new Date()) {
  const d = new Date(at);
  const daysAgo = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 86400000);
  if (daysAgo === 0) return `${t('planForm.today')} ${formatTime(d)}`;
  if (daysAgo === 1) return `${t('planForm.yesterday')} ${formatTime(d)}`;
  return formatShortDateTime(d, language);
}

// New money still waiting, in the shape Money's list draws, for the household
// on screen. Changes and deletions are marks on what is there: withPending.
export function pendingRecords(pending, { household, user, members }) {
  const out = { expenses: [], income: [], savings: [] };
  for (const entry of pending) {
    const list = out[(entry.url || '').slice(1)];
    if (!list || entry.method !== 'post' || String(entry.household) !== String(household)) continue;
    const body = bodyOf(entry);
    if (typeof body.amount !== 'number') continue;
    const id = typeof body.owner === 'string' ? body.owner : user.id;
    const name = members.find((m) => String(m._id) === String(id))?.name || user.name;
    list.push({ ...body, _id: entry.id, pending: true, owner: { _id: id, name } });
  }
  return out;
}

// The money lists as they should be drawn while something waits: new entries
// added, and a record with a change or a deletion on its way marked as such.
// It keeps the server's figures, so the list and the sums above it agree; left
// unmarked, a deleted expense just stood there as if nothing had happened.
export function withPending(lists, pending, ctx) {
  if (!pending.length) return lists;
  const waits = {};
  for (const { url, method, household } of pending) {
    const [, kind, id] = (url || '').split('/');
    if (method === 'post' || !id || String(household) !== String(ctx.household) || waits[`${kind}/${id}`] === 'delete') continue;
    waits[`${kind}/${id}`] = method === 'delete' ? 'delete' : 'change';
  }
  const added = pendingRecords(pending, ctx);
  return Object.fromEntries(
    Object.entries(lists).map(([kind, list]) => [
      kind,
      list && [...list.map((e) => (waits[`${kind}/${e._id}`] ? { ...e, waits: waits[`${kind}/${e._id}`] } : e)), ...(added[kind] || [])],
    ])
  );
}
