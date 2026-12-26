// The devices an account is signed in on, in words.

import { askedAt, memberSince } from './household';

const DAY_MS = 86400000;
const midnight = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

// "danas u 18:40", "juče u 18:40", "12. januara". The hour of a day last
// month tells nobody anything.
export function lastUsed(at, t, language, now = new Date()) {
  const recent = Math.round((midnight(now) - midnight(new Date(at))) / DAY_MS) <= 1;
  return recent ? askedAt(at, t, language, now) : memberSince(at, language, now);
}

export const deviceTitle = (session, t) => session.device || t('devices.unknown');

// The server is told a name and nothing else, so this goes by the name.
export const deviceIcon = (session) => (/\b(tab|tablet|pad|ipad)\b/i.test(session.device || '') ? 'tablet-portrait-outline' : 'phone-portrait-outline');
