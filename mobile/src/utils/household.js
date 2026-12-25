// What the household screens work out from what the server says: which face
// the invitation shows, who may do what, and a refusal in words.

import { formatTime, monthNameAfterDay } from '../i18n/dateFormat';

const live = (at, now) => at && new Date(at) > now;

// The invitation as this phone can show it. The server says only that a code
// is out and until when; the code itself was given once, to the phone that
// made it (`minted`). Ours is shown while it is the one that is out: another
// member may have made a new one since, or somebody used it.
export function inviteState(household, minted, now = new Date()) {
  const at = household?.invite?.expiresAt;
  if (!live(at, now)) return { kind: 'none' };
  // At most the day a code lasts: by a clock a little behind the server's it
  // is a few seconds more, which rounds up to 25.
  const hours = Math.min(24, Math.ceil((new Date(at) - now) / 3600000));
  const ours = minted && new Date(minted.expiresAt).getTime() === new Date(at).getTime();
  return ours ? { kind: 'code', code: minted.code, hours } : { kind: 'hidden', hours };
}

export function isOwner(household, userId) {
  return !!household?.owner && !!userId && String(household.owner) === String(userId);
}

// Who becomes the owner when this person leaves; null when they are not the
// owner. Members come longest-standing first.
export function nextOwner(household, userId) {
  if (!isOwner(household, userId)) return null;
  return household.members.find((m) => String(m._id) !== String(userId)) || null;
}

const dayMonth = (d, language) => {
  const month = monthNameAfterDay(d.getMonth(), language);
  return language === 'sr' ? `${d.getDate()}. ${month}` : `${month} ${d.getDate()}`;
};

const midnight = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

// "danas u 18:40", as it reads in the middle of a sentence.
export function askedAt(at, t, language, now = new Date()) {
  const d = new Date(at);
  const time = formatTime(d);
  const daysAgo = Math.round((midnight(now) - midnight(d)) / 86400000);
  if (daysAgo === 0) return t('household.today', { time });
  if (daysAgo === 1) return t('household.yesterday', { time });
  return t('household.onDay', { day: dayMonth(d, language), time });
}

// "3. jula", with the year when it was not this one; null when not known.
export function memberSince(at, language, now = new Date()) {
  const d = new Date(at);
  if (!at || Number.isNaN(d.getTime())) return null;
  if (d.getFullYear() === now.getFullYear()) return dayMonth(d, language);
  return language === 'sr' ? `${dayMonth(d, language)} ${d.getFullYear()}.` : `${dayMonth(d, language)}, ${d.getFullYear()}`;
}

const KNOWN = ['WRONG_CODE', 'FULL', 'ALREADY_IN', 'WAITING_APPROVAL', 'NOT_WAITING', 'NOT_OWNER'];

// { key, params } for the pause after too many wrong tries, or null.
export function slowDown(err) {
  const body = err?.response?.data;
  if (body?.code !== 'SLOW_DOWN') return null;
  return { key: 'slowDown', params: { count: Math.max(1, Math.ceil((body.retryAfter || 60) / 60)) } };
}

// { key, params } for whatever the server, or the lack of one, answered.
export function refusal(err) {
  if (!err?.response) return { key: 'toast.needsConnection' };
  const { code } = err.response.data || {};
  return slowDown(err) || { key: KNOWN.includes(code) ? `household.no.${code}` : 'toast.saveFailed' };
}
