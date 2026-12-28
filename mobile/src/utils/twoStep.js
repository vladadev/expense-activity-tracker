// The second step at sign-in, as far as it can be worked out without a screen:
// how codes are shown and typed, the file they are kept in, and when it turns
// off. The rules themselves are the server's, backend/src/utils/twoStep.js.

import { formatTime, monthName, onWeekday } from '../i18n/dateFormat';
import { cleanInviteCode, INVITE_LENGTH } from './authForm';

// From asking for it to be turned off until it is. A test compares it with the
// server's.
export const OFF_WAIT_MS = 3 * 24 * 60 * 60 * 1000;

// Four at a time, for whoever has to type it over.
export const groupKey = (key) => (String(key || '').match(/.{1,4}/g) || []).join(' ');

// A backup code is the same ten characters as an invitation, and is cleaned up
// the same way. It is shown as it stands in the file, with a dash.
export const BACKUP_LENGTH = INVITE_LENGTH;
export const groupBackupCode = (code) => (code.length > 5 ? `${code.slice(0, 5)}-${code.slice(5)}` : code);

// For a field that takes a code of either kind: what to send, or null while it
// is neither.
export function typedCode(value) {
  const typed = String(value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return /^\d{6}$/.test(typed) || typed.length === BACKUP_LENGTH ? cleanInviteCode(typed) : null;
}

const madeOn = (d, language) =>
  language === 'sr' ? `${d.getDate()}. ${d.getMonth() + 1}. ${d.getFullYear()}.` : `${monthName(d.getMonth(), language)} ${d.getDate()}, ${d.getFullYear()}`;

// What the file holds, and what is sent when somebody sends them to themselves.
export function codesText({ codes, email, t, language, now = new Date() }) {
  return [
    t('twoStep.fileHead'),
    t('twoStep.fileAccount', { email }),
    t('twoStep.fileMade', { day: madeOn(now, language) }),
    '',
    ...codes,
    '',
    t('twoStep.fileNote'),
    '',
  ].join('\n');
}

const NAME_LENGTH = 80;

// The name as typed, made into one Android takes. Nothing typed: the one offered.
export function fileName(typed, t) {
  const name = String(typed || '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '')
    .trim()
    .replace(/\.txt$/i, '')
    .replace(/^\.+/, '')
    .slice(0, NAME_LENGTH)
    .trim();
  return `${name || t('twoStep.fileDefault')}.txt`;
}

const midnight = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

// "u četvrtak", "sutra", "danas u 18:40", as it reads inside a sentence. It is
// never more than three days away, so the day of the week is enough.
export function offWhen(at, t, language, { hour = false, now = new Date() } = {}) {
  const d = new Date(at);
  const time = formatTime(d);
  const days = Math.round((midnight(d) - midnight(now)) / 86400000);
  if (days <= 0) return t('twoStep.today', { time });
  const day = days === 1 ? t('twoStep.tomorrow') : onWeekday(d, language);
  return hour ? t('twoStep.at', { day, time }) : day;
}

// How it stands, for the row in Settings. Null for no row at all: not known, or
// not to be had on this server.
export function stateLine(status, t, language, now) {
  if (status?.on) return status.offAt ? t('twoStep.ending', { when: offWhen(status.offAt, t, language, { now }) }) : t('twoStep.on');
  return status?.offered ? t('twoStep.off') : null;
}
