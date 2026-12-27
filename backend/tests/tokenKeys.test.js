const { test, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const { signAccess, verifyToken, assertSecrets } = require('../src/utils/jwt');

const [first, second] = ['a'.repeat(40), 'b'.repeat(40)];
const before = process.env.JWT_SECRET;
beforeEach(() => {
  process.env.JWT_SECRET = first;
  delete process.env.JWT_SECRET_PREVIOUS;
});
after(() => {
  process.env.JWT_SECRET = before;
  delete process.env.JWT_SECRET_PREVIOUS;
});

test('the server does not start with a short key, or none', () => {
  assertSecrets();
  process.env.JWT_SECRET = 'x'.repeat(31);
  assert.throws(assertSecrets, /32 bytes/);
  delete process.env.JWT_SECRET;
  assert.throws(assertSecrets, /32 bytes/);
  Object.assign(process.env, { JWT_SECRET: first, JWT_SECRET_PREVIOUS: 'short' });
  assert.throws(assertSecrets, /32 bytes/);
});

test('with a new key, tokens signed by the one before still count, until it is taken out', () => {
  const user = { _id: '65a000000000000000000001', name: 'Ana', tokenVersion: 2 };
  const token = signAccess(user, { _id: '65a000000000000000000002', generation: 3 });
  process.env.JWT_SECRET = second;
  assert.throws(() => verifyToken(token));
  process.env.JWT_SECRET_PREVIOUS = first;
  assert.equal(verifyToken(token).tv, 2);
});

test('a token that is not of a device is refused, even with the right key', () => {
  const claims = { sub: '65a000000000000000000001', tv: 2 };
  assert.throws(() => verifyToken(jwt.sign(claims, first, { expiresIn: '30d' })));
  assert.throws(() => verifyToken(jwt.sign({ ...claims, sid: '65a000000000000000000002' }, first, { expiresIn: 60 })));
});
