const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer, stopTestServer, api, createUser } = require('./helpers');
const User = require('../src/models/User');

before(startTestServer);
after(stopTestServer);

const register = (user, expoPushToken) => api('/api/push-token', { method: 'POST', body: { expoPushToken } }, user.token);
const stored = async (user) => (await User.findById(user.user.id)).expoPushToken;
let n = 0;
const newPhone = () => `ExponentPushToken[phone-${Date.now()}-${(n += 1)}]`;

test('a phone belongs to the account that registered it last', async () => {
  const first = await createUser('PhoneFirst');
  const second = await createUser('PhoneSecond');
  const phone = newPhone();
  assert.equal((await register(first, phone)).status, 200);
  assert.equal((await register(second, phone)).status, 200);
  assert.equal(await stored(first), null);
  assert.equal(await stored(second), phone);
});

test('only an Expo push token is accepted, and a refused one changes nothing', async () => {
  const user = await createUser('PhoneFormat');
  const phone = newPhone();
  await register(user, phone);
  const bad = ['x', 'https://example.com', 'ExponentPushToken[]', 'ExponentPushToken[a b]', `ExponentPushToken[${'a'.repeat(300)}]`, { $ne: null }, ['a'], 7, true, ''];
  for (const value of bad) assert.equal((await register(user, value)).status, 400, JSON.stringify(value).slice(0, 40));
  assert.equal(await stored(user), phone);
  assert.equal((await register(user, 'ExpoPushToken[Ab_9-z]')).status, 200, 'the newer spelling');
});

test('signing out stops the notifications', async () => {
  const user = await createUser('PhoneOut');
  await register(user, newPhone());
  assert.equal((await api('/api/auth/logout', { method: 'POST' }, user.token)).status, 200);
  assert.equal(await stored(user), null);
});

test('signing out on one phone leaves the other one alone, when the app says which it is', async () => {
  const user = await createUser('PhoneTwo');
  const other = newPhone();
  await register(user, other);
  await api('/api/auth/logout', { method: 'POST', body: { expoPushToken: newPhone() } }, user.token);
  assert.equal(await stored(user), other);
  await api('/api/auth/logout', { method: 'POST', body: { expoPushToken: other } }, user.token);
  assert.equal(await stored(user), null);
});
