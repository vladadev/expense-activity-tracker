const { test, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const { signToken, signAccess, verifyToken, assertSecrets } = require('../src/utils/jwt');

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
  const tokens = [signToken(user), signAccess(user, { _id: '65a000000000000000000002', generation: 3 })];
  process.env.JWT_SECRET = second;
  for (const t of tokens) assert.throws(() => verifyToken(t));
  process.env.JWT_SECRET_PREVIOUS = first;
  for (const t of tokens) assert.equal(verifyToken(t).tv, 2);
});
