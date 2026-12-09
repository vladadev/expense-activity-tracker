import { SEPARATORS } from '../i18n/numberFormat';

// An amount as it is typed, and as it is shown while it is typed.
//
// The value a form holds is plain: digits and at most one '.', at most two
// decimals — "1569", "1569.5". That is what parseFloat expects. The keyboard
// does not agree: Android's decimal pad offers both ',' and '.', and in a
// Serbian-speaking hand the comma is the decimal one. parseFloat("1569,50")
// is 1569, so an amount with decimals typed with a comma was saved without
// them, silently.

// Longer than any real household amount, short enough to fit on one line.
export const MAX_WHOLE_DIGITS = 10;

export function cleanAmount(text) {
  let s = String(text ?? '').replace(/,/g, '.').replace(/[^0-9.]/g, '');
  const dot = s.indexOf('.');
  if (dot !== -1) {
    // Only the first separator counts; later ones are a slip of the thumb.
    s = s.slice(0, dot + 1) + s.slice(dot + 1).replace(/\./g, '');
  }
  let [whole, fraction] = dot === -1 ? [s, undefined] : s.split('.');
  // A separator typed first means "nought point something".
  if (whole === '' && fraction !== undefined) whole = '0';
  // "007" is 7; a single 0 stays, it may be the start of "0.50".
  whole = whole.replace(/^0+(?=\d)/, '').slice(0, MAX_WHOLE_DIGITS);
  if (fraction === undefined) return whole;
  return `${whole}.${fraction.slice(0, 2)}`;
}

// What the amount looks like while it is being typed, split in two: what has
// been typed, grouped and in the language's separators, and the decimals that
// have not been typed yet, which the field draws faded. "1569" reads
// "1.569" + ",00"; "1569.5" reads "1.569,5" + "0"; nothing at all reads
// "" + "0,00".
export function amountDisplay(raw, language = 'sr') {
  const { group, decimal } = SEPARATORS[language] || SEPARATORS.sr;
  const value = cleanAmount(raw);
  if (value === '') return { typed: '', ghost: `0${decimal}00` };
  const [whole, fraction] = value.split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, group);
  if (fraction === undefined) return { typed: grouped, ghost: `${decimal}00` };
  return { typed: `${grouped}${decimal}${fraction}`, ghost: '0'.repeat(2 - fraction.length) };
}
