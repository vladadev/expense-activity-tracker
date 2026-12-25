import { localDayKey } from './notificationFeed';

// The activity log worked out from what the server keeps: which tile a record
// belongs under, how many each tile has, how the list is cut into days, and
// what a tap may open. The member card's number and date live here too, as
// they come from the same household read.

export const ACTIVITY_FILTERS = ['all', 'money', 'plan', 'lists', 'account'];

const BY_ENTITY = {
  expense: 'money',
  income: 'money',
  savings: 'money',
  event: 'plan',
  wishlistItem: 'lists',
  wishlistCategory: 'lists',
  auth: 'account',
  pushToken: 'account',
  member: 'member',
};

const BY_SCOPE = { expense: 'money', event: 'plan', wishlist: 'lists', todo: 'lists' };

// 'money' | 'plan' | 'lists' | 'account' | 'member' | 'other'. A renamed category is
// logged without its scope, so `scopeOf(id)` may name it from the categories
// already loaded; one it cannot name is 'other', shown only under "all".
export function activityKind(log, scopeOf) {
  if (log.entityType === 'category') {
    const scope = log.details?.scope || (scopeOf && log.entityId ? scopeOf(log.entityId) : null);
    return BY_SCOPE[scope] || 'other';
  }
  return BY_ENTITY[log.entityType] || 'other';
}

// "All" is everything a person did to the household's records. Signing in and
// a phone registering for pushes are kept under the account, where they do not
// bury the records. Who came and went is in both.
function keeps(filter, kind) {
  if (kind === 'member') return filter === 'all' || filter === 'account';
  if (filter === 'all') return kind !== 'account';
  return kind === filter;
}

export function filterActivity(logs, filter, scopeOf) {
  return (logs || []).filter((log) => keeps(filter, activityKind(log, scopeOf)));
}

export function countActivity(logs, scopeOf) {
  const counts = Object.fromEntries(ACTIVITY_FILTERS.map((f) => [f, 0]));
  for (const log of logs || []) {
    const kind = activityKind(log, scopeOf);
    for (const f of ACTIVITY_FILTERS) if (keeps(f, kind)) counts[f] += 1;
  }
  return counts;
}

// Newest first in, a section per local day out, newest day first.
export function daySections(logs) {
  const byDay = new Map();
  for (const log of logs || []) {
    const key = localDayKey(log.createdAt);
    if (!byDay.has(key)) byDay.set(key, []);
    byDay.get(key).push(log);
  }
  return [...byDay].map(([key, data]) => ({ key, data }));
}

const OPENS = new Set(['expense', 'income', 'savings', 'event', 'wishlistItem']);

export function isOpenable(log) {
  return OPENS.has(log?.entityType) && log.action !== 'delete' && !!log.entityId;
}

// For the settings row: the newest thing done to a record, or null.
export function latestActivity(logs) {
  return (logs || []).find((log) => activityKind(log) !== 'account') || null;
}

// { number: '0002', since } — the order you joined the household in, and when.
export function memberCard(household, userId) {
  if (!household?.members?.length || userId == null) return null;
  const id = String(userId);
  const index = household.members.findIndex((m) => String(m._id ?? m.id) === id);
  if (index < 0) return null;
  return { number: String(index + 1).padStart(4, '0'), since: household.members[index].joinedAt ?? null };
}
