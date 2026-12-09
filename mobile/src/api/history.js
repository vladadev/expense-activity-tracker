import { cachedGet, peekCache } from './cachedGet';

// The household's three money lists, read the same way by every screen that
// needs them.
//
// "The same way" is the whole point. The cache is keyed by URL and parameters,
// so two screens that ask for the expense history with different parameters
// hold two copies and share neither: Money used to read it up to today and
// would never have found one read up to the end of the year. Asking through
// here is what lets Analysis open on figures Money has already fetched.
//
// The expense list runs to the end of the current year, not to today: an
// expense entered for a later day this month belongs in this month's total,
// and the year view counts the whole year. Screens that want "up to today"
// cut it themselves.

function expenseParams(now = new Date()) {
  return { from: '2000-01-01', to: `${now.getFullYear()}-12-31` };
}

const SOURCES = {
  expenses: { url: '/expenses', params: expenseParams, pick: (data) => data?.expenses },
  income: { url: '/income', params: () => undefined, pick: (data) => data?.entries },
  savings: { url: '/savings', params: () => undefined, pick: (data) => data?.entries },
};

export const HISTORY_KINDS = Object.keys(SOURCES);

// What is already in memory for this list, or null. Lets a screen draw its
// first frame from what the app knows instead of from a skeleton.
export function peekHistory(kind) {
  const source = SOURCES[kind];
  const data = peekCache(source.url, source.params());
  const list = source.pick(data);
  return Array.isArray(list) ? list : null;
}

// The list, from memory when it is young enough and from the network when it
// is not. Resolves to { list, stale, at }.
export async function loadHistory(kind) {
  const source = SOURCES[kind];
  const params = source.params();
  const res = await cachedGet(source.url, params ? { params } : undefined);
  const list = source.pick(res.data);
  return { list: Array.isArray(list) ? list : [], stale: res.stale, at: res.at };
}
