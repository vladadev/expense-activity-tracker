// One typed line instead of a form.
//
// The quick-add bar on the Lists tab takes "Tiganj 28 cm 3200" and makes an
// item called "Tiganj 28 cm" costing 3.200. The rule is plain on purpose: the
// LAST number on the line is the price, if the line has anything left to be
// the name. It does misfire on "Tiganj 28", which is why the bar shows the
// price as a chip with an × that puts the number back.
//
// A pasted shop link goes to the item's link rather than its name, wherever
// on the line it was pasted.

const LINK = /^(https?:\/\/|www\.)\S+$/i;
// The same limits as the price field: ten digits, and two decimals at most.
const isPrice = (n) => n < 1e10 && Number(n.toFixed(2)) === n;
const NUMBER = /^\d(?:[\d.,]*\d)?$/;

const CURRENCY_WORDS = {
  din: 'RSD',
  dinara: 'RSD',
  rsd: 'RSD',
  '€': 'EUR',
  eur: 'EUR',
  evra: 'EUR',
  e: 'EUR',
  $: 'USD',
  usd: 'USD',
};

// "3.200" and "3,200" are thousands; "1569,50" and "3,2" are decimals; with
// both marks, as in "1.569,50" or "1,569.50", the last one is the decimal.
export function parseNumberToken(token) {
  const s = String(token ?? '');
  if (!NUMBER.test(s)) return null;
  const lastDot = s.lastIndexOf('.');
  const lastComma = s.lastIndexOf(',');
  if (lastDot !== -1 && lastComma !== -1) {
    const decimalAt = Math.max(lastDot, lastComma);
    const whole = s.slice(0, decimalAt).replace(/[.,]/g, '');
    return Number(`${whole}.${s.slice(decimalAt + 1)}`);
  }
  const mark = lastDot !== -1 ? '.' : lastComma !== -1 ? ',' : null;
  if (!mark) return Number(s);
  const parts = s.split(mark);
  if (parts.length === 2 && parts[1].length <= 2) return Number(`${parts[0]}.${parts[1]}`);
  const grouped = parts[0].length <= 3 && parts.slice(1).every((p) => p.length === 3);
  return grouped ? Number(parts.join('')) : null;
}

// A number with its currency glued on: "15€", "450din".
function priceToken(token) {
  const m = /^(\d(?:[\d.,]*\d)?)(din|dinara|rsd|€|eur|evra|e|\$|usd)?$/i.exec(token);
  if (!m) return null;
  const value = parseNumberToken(m[1]);
  if (value == null || !isPrice(value)) return null;
  return { value, currency: m[2] ? CURRENCY_WORDS[m[2].toLowerCase()] : null };
}

export function parseQuickAdd(text, { prices = true } = {}) {
  const tokens = String(text ?? '').trim().split(/\s+/).filter(Boolean);

  let link = null;
  const linkAt = tokens.findIndex((t) => LINK.test(t));
  if (linkAt !== -1) link = tokens.splice(linkAt, 1)[0];

  let price = null;
  let currency = null;
  if (prices && tokens.length > 1) {
    const last = tokens[tokens.length - 1];
    const word = CURRENCY_WORDS[last.toLowerCase()];
    const before = tokens.length > 2 ? priceToken(tokens[tokens.length - 2]) : null;
    if (word && before && before.currency == null) {
      price = before.value;
      currency = word;
      tokens.splice(-2, 2);
    } else {
      const read = priceToken(last);
      if (read) {
        price = read.value;
        currency = read.currency;
        tokens.pop();
      }
    }
  }

  return { title: tokens.join(' '), price, currency, link };
}

// The shortcuts behind the bell on the To-Do bar. "Tonight" stops being
// offered half an hour before it would be, so it never sets a reminder for a
// time that has, in practice, already gone.
export function reminderChoices(now) {
  const y = now.getFullYear();
  const m = now.getMonth();
  const d = now.getDate();
  const choices = [];
  if (now < new Date(y, m, d, 19, 30)) choices.push({ key: 'tonight', at: new Date(y, m, d, 20, 0) });
  choices.push({ key: 'tomorrowMorning', at: new Date(y, m, d + 1, 9, 0) });
  return choices;
}
