// Numbers formatted by hand, by the app's language — not the phone's.
//
// toLocaleString followed the phone's own locale (and Hermes has no full ICU
// to fall back on), so an app set to Serbian on a phone set to English wrote
// "49,720" where Serbian writes "49.720". The separators are the language's,
// so they are decided here, the same way dateFormat.js decides the dates.

export const SEPARATORS = {
  sr: { group: '.', decimal: ',' },
  en: { group: ',', decimal: '.' },
};

export function formatNumber(value, language = 'sr', decimals = 0) {
  const { group, decimal } = SEPARATORS[language] || SEPARATORS.sr;
  const n = Number(value);
  if (!Number.isFinite(n)) return String(value);
  const negative = n < 0;
  const fixed = Math.abs(n).toFixed(decimals);
  const [whole, fraction] = fixed.split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, group);
  // "-0" is not a number anybody wrote down.
  const sign = negative && Number(fixed) !== 0 ? '-' : '';
  return sign + grouped + (fraction ? decimal + fraction : '');
}
