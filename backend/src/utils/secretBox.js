// Keeps the one thing in the database that has to be read back: the secret an
// app for codes shares with the server. A password can be kept as a hash; this
// cannot, so it is sealed (AES-256-GCM) with a key that is not in the database.
// A copy of the database alone, a backup included, is then not enough.
//
// The key is TWO_STEP_KEY. Without it the second step is not offered. Changing
// it makes every sealed secret unreadable, and their owners would have to have
// the second step turned off, so it belongs in the backup next to JWT_SECRET.
const crypto = require('crypto');

const MIN_KEY_BYTES = 32;
const START = 'v1.';

const hasKey = () => Boolean(process.env.TWO_STEP_KEY);

function assertKey() {
  if (hasKey() && Buffer.byteLength(process.env.TWO_STEP_KEY) < MIN_KEY_BYTES) {
    throw new Error(`TWO_STEP_KEY must be at least ${MIN_KEY_BYTES} bytes long`);
  }
}

// One key for each use, so that what is made for one says nothing about another.
function keyOf(use) {
  if (!hasKey()) throw new Error('TWO_STEP_KEY is not set');
  return Buffer.from(crypto.hkdfSync('sha256', process.env.TWO_STEP_KEY, '', `pond-keep ${use}`, 32));
}

// `owner` is sealed in with it: moved to another account, it does not open.
function seal(text, owner) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', keyOf('seal'), iv);
  cipher.setAAD(Buffer.from(String(owner)));
  const body = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  return START + Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64url');
}

function open(sealed, owner) {
  if (!sealed.startsWith(START)) throw new Error('Not sealed here');
  const bytes = Buffer.from(sealed.slice(START.length), 'base64url');
  const decipher = crypto.createDecipheriv('aes-256-gcm', keyOf('seal'), bytes.subarray(0, 12), { authTagLength: 16 });
  decipher.setAAD(Buffer.from(String(owner)));
  decipher.setAuthTag(bytes.subarray(12, 28));
  return Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString('utf8');
}

// For what only has to be recognised again.
const markOf = (text) => crypto.createHmac('sha256', keyOf('mark')).update(text).digest('base64url');

module.exports = { hasKey, assertKey, seal, open, markOf };
