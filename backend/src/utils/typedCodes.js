// Codes a person reads off one screen and types into another.
const crypto = require('crypto');

// Unambiguous alphabet: no O/0, I/1, or similar-looking pairs, because these
// codes get read aloud or typed from a screenshot.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const LENGTH = 10;

const randomCode = () => Array.from({ length: LENGTH }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]).join('');

// As typed: small letters, spaces and dashes are all fine.
function clean(value) {
  return typeof value === 'string' ? value.toUpperCase().replace(/[^A-Z0-9]/g, '') : '';
}

module.exports = { randomCode, clean };
