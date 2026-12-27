// How a password is kept, and compared.
//
// Two ways are read. bcrypt is the old one: it looks at the first 72 bytes only
// and costs an attacker with the right hardware little. Argon2id also takes
// memory, which is what makes guessing dear, and Node has it built in.
//
// A server from before this file reads bcrypt alone. So bcrypt is still written
// until this one has been live for a while: going one step back must not lock
// anybody out. Whoever signs in is then moved to the way in use.
const crypto = require('crypto');
const { promisify } = require('util');
const bcrypt = require('bcryptjs');

const argon2 = promisify(crypto.argon2);

const kept = { as: 'bcrypt' };

const BCRYPT_COST = 10;
// The least OWASP asks for: 19 MiB, two passes, one lane. Other numbers would be
// a third way, added beside this one: what is kept already was made with these.
const ARGON = { memory: 19456, passes: 2, parallelism: 1 };
const START = `$argon2id$v=19$m=${ARGON.memory},t=${ARGON.passes},p=${ARGON.parallelism}$`;
const SALT_BYTES = 16;
const HASH_BYTES = 32;

const unpadded = (bytes) => bytes.toString('base64').replace(/=+$/, '');
const derive = (password, salt) => argon2('argon2id', { message: password, nonce: salt, tagLength: HASH_BYTES, ...ARGON });

const ways = {
  bcrypt: {
    wrote: (hash) => /^\$2[aby]\$/.test(hash),
    hash: (password) => bcrypt.hash(password, BCRYPT_COST),
    matches: (password, hash) => bcrypt.compare(password, hash),
  },
  argon2id: {
    wrote: (hash) => hash.startsWith(START),
    async hash(password) {
      const salt = crypto.randomBytes(SALT_BYTES);
      return `${START}${unpadded(salt)}$${unpadded(await derive(password, salt))}`;
    },
    async matches(password, hash) {
      const [salt, rest] = hash.slice(START.length).split('$').map((part) => Buffer.from(part, 'base64'));
      if (salt.length !== SALT_BYTES || rest?.length !== HASH_BYTES) return false;
      return crypto.timingSafeEqual(rest, await derive(password, salt));
    },
  },
};

const hash = (password) => ways[kept.as].hash(password);

// Compared with when there is no account, so that it costs the same as one.
const nobodys = {};

async function matches(password, hashed) {
  const way = Object.values(ways).find((w) => typeof hashed === 'string' && w.wrote(hashed));
  if (way) return way.matches(password, hashed);
  nobodys[kept.as] ??= hash(crypto.randomBytes(16).toString('hex'));
  await ways[kept.as].matches(password, await nobodys[kept.as]);
  return false;
}

// Kept in a way no longer in use.
const outdated = (hashed) => !ways[kept.as].wrote(hashed);

module.exports = { hash, matches, outdated, kept };
