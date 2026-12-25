// What each kind of field may hold, for every route that takes one.
//
// The models check that a number is a number, but not that it can be added up:
// 1e400 in a request arrives as Infinity, and one such amount turns every sum
// it is part of into nothing. They also turn things into what they are not,
// `true` into 1 and an object into a query, so the kind is checked here, before
// anything reaches the database.
//
// The limits are the ones the app's own fields have.
const MAX = { title: 200, description: 500, notes: 2000, link: 2000, ids: 1000 };
const MAX_AMOUNT = 9999999999.99;
const DAY_MS = 24 * 60 * 60 * 1000;

// `why` is for the app, which says it in the language it is in. `error` is for
// an app that does not know it.
class Invalid extends Error {
  constructor(field, why, say, more = {}) {
    super(say);
    this.name = 'Invalid';
    this.status = 400;
    this.body = { error: say, code: 'INVALID', field, why, ...more };
  }
}

const LABELS = { title: 'The title', description: 'The description', notes: 'The note', link: 'The link' };

const wrongForm = (field) => new Invalid(field, 'form', `${field} is not in the right form`);
const tooLong = (field, max) =>
  new Invalid(field, 'long', `${LABELS[field] || field} is too long: ${max} characters at most`, { max });

// Chosen from a list that has changed since: somebody else in the household
// deleted it while the form was open, or while the entry waited on a phone.
const goneCategory = (field, name) => new Invalid(field, 'category', `Unknown category: ${name}`);
const goneList = () => new Invalid('category', 'list', 'Unknown wishlist folder');
const badName = (say) => new Invalid('name', 'name', say);

const number = (least) => (value, field) => {
  if (value === null) return null;
  if (typeof value !== 'number') throw wrongForm(field);
  if (value > MAX_AMOUNT) throw new Invalid(field, 'large', 'The amount is too large');
  // Through text, because 0.29 * 100 is not 29 in a computer.
  if (!(value >= least) || Number(value.toFixed(2)) !== value) {
    throw new Invalid(field, 'amount', 'Enter an amount above zero, with two decimals at most');
  }
  return value;
};

const amount = number(0.01);
const price = number(0);

const text = (max) => (value, field) => {
  if (value === null) return null;
  if (typeof value !== 'string') throw wrongForm(field);
  if (value.length > max) throw tooLong(field, max);
  return value;
};

// A web page, or nothing. The app opens it on a tap, so nothing that would
// start a call, a file or another app. The beginning may be missing: people
// type `temu.com`, and the app adds https:// before opening.
function link(value, field) {
  const url = text(MAX.link)(value, field)?.trim();
  if (!url) return value === null ? null : '';
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(url)?.[1];
  const page = scheme === undefined || /^https?:\/\//i.test(url) || (scheme.includes('.') && /^[^:]+:\d{1,5}([/?#]|$)/.test(url));
  if (/\s/.test(url) || !page) throw new Invalid(field, 'link', 'Enter a web link, such as https://example.com');
  return url;
}

const DAY = /^(\d{4})-(\d{2})-(\d{2})(T\d{2}:\d{2}(:\d{2}(\.\d{1,9})?)?(Z|[+-]\d{2}:?\d{2})?)?$/;

// A day, alone or with the time. A day more on both ends, because midnight
// here is still the day before in Greenwich.
const day = (firstYear, lastYear) => {
  const from = Date.UTC(firstYear, 0, 1) - DAY_MS;
  const to = Date.UTC(lastYear + 1, 0, 1) + DAY_MS;
  return (value, field) => {
    if (value === null || value === '') return null;
    if (typeof value !== 'string') throw wrongForm(field);
    const [, y, m, d] = (DAY.exec(value) || []).map(Number);
    const at = new Date(value);
    // 31 February is read as 3 March, without a word.
    const real = new Date(Date.UTC(y, m - 1, d)).getUTCDate() === d && m <= 12;
    if (!real || !(at >= from && at < to)) throw new Invalid(field, 'date', 'That date cannot be used');
    return at;
  };
};

const moneyDay = day(2000, 2100);
// Birthdays are plans too.
const planDay = day(1900, 2100);

function time(value, field) {
  if (value === null || value === '') return null;
  if (typeof value !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) throw wrongForm(field);
  return value;
}

function flag(value, field) {
  if (value !== null && typeof value !== 'boolean') throw wrongForm(field);
  return value;
}

const isId = (value) => typeof value === 'string' && /^[0-9a-f]{24}$/i.test(value);

function id(value, field) {
  if (value !== null && !isId(value)) throw wrongForm(field);
  return value;
}

function ids(value, field) {
  if (!Array.isArray(value) || !value.length || value.length > MAX.ids || !value.every(isId)) throw wrongForm(field);
  return value;
}
ids.required = true;

// The fields that were sent, checked. What was not sent stays out, so an edit
// can tell "leave it" from "empty it". What nobody asked for is left out rather
// than refused: an entry that waited on a phone may come from another version
// of the app.
function read(from, rules) {
  const out = {};
  for (const [field, rule] of Object.entries(rules)) {
    const value = Object.hasOwn(from ?? {}, field) ? from[field] : undefined;
    if (value !== undefined || rule.required) out[field] = rule(value, field);
  }
  return out;
}

// ?name=a&name=b is a list, and ?name[$ne]=a an object that the database would
// take for a command. Nothing here is asked for that way.
function textQuery(req, res, next) {
  const odd = Object.keys(req.query).find((key) => typeof req.query[key] !== 'string');
  next(odd === undefined ? undefined : wrongForm('query'));
}

module.exports = {
  MAX,
  Invalid,
  goneCategory,
  goneList,
  badName,
  read,
  textQuery,
  amount,
  price,
  text,
  link,
  moneyDay,
  planDay,
  time,
  flag,
  id,
  ids,
};
