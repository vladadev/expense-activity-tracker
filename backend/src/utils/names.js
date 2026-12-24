// Names people give to things: an account, a household, a category.
//
// A name travels far from the screen it was typed on. It becomes a key in a
// summary, a line in a mail and the title of a notification, so what is
// allowed is decided once, here.
const MAX_NAME = 60;

// Properties every JavaScript object already has. Used as a key, one of these
// finds something that is not data. Listed rather than asked of an object at
// run time: `__proto__` is missing from it when Node runs with
// --disable-proto=delete, as it does on the server.
const RESERVED = new Set(['__proto__', 'prototype', ...Object.getOwnPropertyNames(Object.prototype)]);

// Control characters, line breaks, and the marks that turn the direction of
// the text around, which can make one name read as another.
const UNPRINTABLE = /[\p{Cc}\u2028\u2029\u202A-\u202E\u2066-\u2069]/u;

// The trimmed name, or null when it cannot be used.
function cleanName(value) {
  if (typeof value !== 'string') return null;
  const name = value.trim();
  if (!name || name.length > MAX_NAME || RESERVED.has(name) || UNPRINTABLE.test(name)) return null;
  return name;
}

module.exports = { cleanName, MAX_NAME };
