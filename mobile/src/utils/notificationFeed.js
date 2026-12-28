// The bell's list, worked out from the raw activity log the server returns:
// which entries fold into one row, which filter keeps what, how rows are cut
// into "new" and days, and what a tap should open.

// Ten minutes between one entry and the next is still "one go": someone
// typing in a receipt or a shopping list.
const GROUP_WINDOW_MS = 10 * 60 * 1000;

const FILTERS = {
  all: null,
  money: ['expense', 'income', 'savings'],
  plan: ['event'],
  lists: ['wishlistItem'],
};

function who(log) {
  return String(log.user?._id || log.user || log.userName || '');
}

// What makes two entries the same kind of thing. Only additions fold: an edit
// or a deletion is worth reading on its own.
function groupKey(log) {
  if (log.action !== 'create' || log.entityType === 'member') return null;
  const folder = log.entityType === 'wishlistItem' ? log.details?.folder || '' : '';
  return `${who(log)}|${log.entityType}|${folder}`;
}

function rowOf(logs) {
  const first = logs[0];
  return {
    key: logs.map((l) => l._id).join('+'),
    logs,
    entityType: first.entityType,
    action: first.action,
    userName: first.userName,
    user: first.user,
    createdAt: first.createdAt,
    read: logs.every((l) => l.read),
  };
}

// `logs` newest first, as the server sends them.
export function groupNotifications(logs, windowMs = GROUP_WINDOW_MS) {
  const rows = [];
  let current = null;
  let currentKey = null;
  for (const log of logs || []) {
    const key = groupKey(log);
    const last = current && current[current.length - 1];
    const close = last && new Date(last.createdAt) - new Date(log.createdAt) <= windowMs;
    if (key && key === currentKey && close) {
      current.push(log);
      continue;
    }
    if (current) rows.push(rowOf(current));
    current = [log];
    currentKey = key;
  }
  if (current) rows.push(rowOf(current));
  return rows;
}

export function filterRows(rows, filter) {
  const kinds = FILTERS[filter];
  return kinds ? rows.filter((r) => kinds.includes(r.entityType)) : rows;
}

export function localDayKey(dateLike) {
  const d = new Date(dateLike);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// Unread first, under "new"; then a section per day, newest day first.
export function sectionRows(rows) {
  const fresh = rows.filter((r) => !r.read);
  const sections = fresh.length ? [{ key: 'new', data: fresh }] : [];
  const byDay = new Map();
  for (const r of rows) {
    if (!r.read) continue;
    const key = localDayKey(r.createdAt);
    if (!byDay.has(key)) byDay.set(key, []);
    byDay.get(key).push(r);
  }
  for (const [key, data] of byDay) sections.push({ key, data });
  return sections;
}

// What a tap opens: { entityType, ids, household? }, or null for nothing (a
// deletion). Takes a row from the list or the data a push carried. For news of
// a member also `change`, since a request and a farewell open differently.
export function notificationTarget(source) {
  if (!source) return null;
  if (source.logs) {
    if (source.action === 'delete') return null;
    const ids = source.logs.map((l) => l.entityId).filter(Boolean);
    if (!ids.length) return null;
    if (source.entityType === 'member') return { entityType: 'member', ids, change: source.logs[0].details?.change };
    return { entityType: source.entityType, ids };
  }
  if (source.action === 'delete') return null;
  // About the account and not about a record, so there is no id.
  if (source.entityType === 'twoStep') return { entityType: 'twoStep', ids: [] };
  const ids = (source.entityIds || (source.entityId ? [source.entityId] : [])).filter(Boolean).map(String);
  if (!source.entityType || ids.length === 0) return null;
  const target = { entityType: source.entityType, ids };
  if (source.entityType === 'member') target.change = source.action;
  if (source.household) target.household = String(source.household);
  return target;
}

// For an edit that changed the amount, what it was before.
export function previousAmount(log) {
  if (log?.action !== 'update') return null;
  const before = log.details?.before?.amount;
  const after = log.details?.after?.amount;
  if (before == null || after == null || Number(before) === Number(after)) return null;
  return Number(before);
}
