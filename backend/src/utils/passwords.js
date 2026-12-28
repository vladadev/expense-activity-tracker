// How a password is kept, and compared.
//
// Argon2id, which Node has built in: every guess takes memory as well as time,
// and memory is what makes guessing dear. The ones from before it are bcrypt.
// Those are still read, and moved the next time their owner signs in, which is
// the only moment the password itself is here.
//
// A server from before this file reads bcrypt alone, so it is no longer a
// version to go back to.
const crypto = require('crypto');
const { promisify } = require('util');
const bcrypt = require('bcryptjs');

const argon2 = promisify(crypto.argon2);

// The least OWASP asks for: 19 MiB, two passes, one lane. Other numbers would be
// a third way, added beside this one: what is kept already was made with these.
const ARGON = { memory: 19456, passes: 2, parallelism: 1 };
const START = `$argon2id$v=19$m=${ARGON.memory},t=${ARGON.passes},p=${ARGON.parallelism}$`;
const SALT_BYTES = 16;
const HASH_BYTES = 32;

const unpadded = (bytes) => bytes.toString('base64').replace(/=+$/, '');
const derive = (password, salt) => argon2('argon2id', { message: password, nonce: salt, tagLength: HASH_BYTES, ...ARGON });

async function hash(password) {
  const salt = crypto.randomBytes(SALT_BYTES);
  return `${START}${unpadded(salt)}$${unpadded(await derive(password, salt))}`;
}

async function matchesArgon2id(password, hashed) {
  const [salt, rest] = hashed.slice(START.length).split('$').map((part) => Buffer.from(part, 'base64'));
  if (salt.length !== SALT_BYTES || rest?.length !== HASH_BYTES) return false;
  return crypto.timingSafeEqual(rest, await derive(password, salt));
}

const isArgon2id = (hashed) => typeof hashed === 'string' && hashed.startsWith(START);
const isBcrypt = (hashed) => typeof hashed === 'string' && /^\$2[aby]\$/.test(hashed);

// Compared with when there is no account, so that it costs the same as one.
let nobodys;

async function matches(password, hashed) {
  if (isArgon2id(hashed)) return matchesArgon2id(password, hashed);
  if (isBcrypt(hashed)) return bcrypt.compare(password, hashed);
  nobodys ??= hash(crypto.randomBytes(16).toString('hex'));
  await matchesArgon2id(password, await nobodys);
  return false;
}

// Kept in a way that is no longer written.
const outdated = (hashed) => !isArgon2id(hashed);

module.exports = { hash, matches, outdated };
