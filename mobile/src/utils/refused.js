import { slowDown } from './household';

// What the server will not take: kept from being typed where that is possible,
// and otherwise said in the language the app is in. The limits are the ones in
// backend/src/utils/fields.js, and a test compares the two.
export const MAX = { title: 200, description: 500, notes: 2000, link: 2000 };

// The reasons there are words for, as `invalid.<why>`. Any other is one this
// version of the app does not know, and gets the screen's own general words.
const REASONS = ['amount', 'large', 'long', 'link', 'date', 'category', 'list', 'name', 'short', 'leaked'];

export function whyOf(body) {
  return body?.code === 'INVALID' && REASONS.includes(body.why) ? { why: body.why, max: body.max } : null;
}

// The reason in words, or null when there is none to give.
export function refusedText(err, t) {
  const wait = slowDown(err);
  if (wait) return t('tooMany', wait.params);
  const known = whyOf(err?.response?.data);
  return known && t(`invalid.${known.why}`, { max: known.max });
}

// For the lists and categories, where a name can also be taken already.
export function saveRefused(err, t) {
  if (err?.response?.status === 409) return t('invalid.taken');
  return refusedText(err, t) || t('toast.saveFailed');
}

// A web page: http or https, or no beginning at all, which the app adds.
function isPage(address) {
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(address)?.[1];
  if (/\s/.test(address)) return false;
  return scheme === undefined || /^https?:\/\//i.test(address) || (scheme.includes('.') && /^[^:]+:\d{1,5}([/?#]|$)/.test(address));
}

// The address in what was typed or pasted; shops share a sentence with the
// link somewhere inside. Null when there is no address in it.
export function cleanLink(text) {
  const typed = String(text ?? '').trim();
  const address = /https?:\/\/\S+/i.exec(typed)?.[0] ?? typed;
  return isPage(address) ? address : null;
}
