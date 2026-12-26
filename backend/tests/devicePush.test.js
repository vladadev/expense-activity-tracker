const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer, stopTestServer, api, createUser } = require('./helpers');
const { phonesOf } = require('../src/utils/phones');

before(startTestServer);
after(stopTestServer);

const post = (path, body, token) => api(`/api/${path}`, { method: 'POST', body }, token);
const signIn = async (email, device, password = 'password123') => (await post('auth/login', { email, password, format: 2, device })).body;
let n = 0;
const newPhone = () => `ExponentPushToken[device-${Date.now()}-${(n += 1)}]`;
const ring = async (token, phone) => assert.equal((await post('push-token', { expoPushToken: phone }, token)).status, 200);
const phones = async (user) => ((await phonesOf([user.id])).get(String(user.id)) || []).sort();

test('every signed-in device is told, the one with the old app too', async () => {
  const { user, email, token } = await createUser('DevAll');
  const [a, b, c] = [newPhone(), newPhone(), newPhone()].sort();
  await ring((await signIn(email, 'A')).token, a);
  await ring((await signIn(email, 'B')).token, b);
  await ring(token, c);
  assert.deepEqual(await phones(user), [a, b, c]);
});

test('the same phone after the update is told once', async () => {
  const { user, token } = await createUser('DevSwap');
  const phone = newPhone();
  await ring(token, phone);
  await ring((await post('auth/session', { device: 'A' }, token)).body.token, phone);
  assert.deepEqual(await phones(user), [phone]);
});

test('a phone belongs to whoever used it last, whichever app they have', async () => {
  const [first, second, third] = [await createUser('DevOne'), await createUser('DevTwo'), await createUser('DevThree')];
  const phone = newPhone();
  await ring((await signIn(first.email, 'A')).token, phone);
  await ring((await signIn(second.email, 'A')).token, phone);
  assert.deepEqual([await phones(first.user), await phones(second.user)], [[], [phone]]);
  await ring(third.token, phone);
  assert.deepEqual([await phones(second.user), await phones(third.user)], [[], [phone]]);
});

test('signing out, being signed out, and a new password each make it quiet', async () => {
  const { user, email } = await createUser('DevQuiet');
  const [a, b, c, d] = await Promise.all(['A', 'B', 'C', 'D'].map((name) => signIn(email, name)));
  const own = newPhone();
  for (const [s, phone] of [[a, own], [b, newPhone()], [c, newPhone()], [d, newPhone()]]) await ring(s.token, phone);
  assert.equal((await phones(user)).length, 4);
  await post('auth/logout', {}, b.token);
  assert.equal((await phones(user)).length, 3);
  const { sessions } = (await api('/api/auth/sessions', {}, a.token)).body;
  await api(`/api/auth/sessions/${sessions.find((s) => s.device === 'C').id}`, { method: 'DELETE' }, a.token);
  assert.equal((await phones(user)).length, 2);
  await post('auth/change-password', { currentPassword: 'password123', newPassword: 'changed-pass-1' }, a.token);
  assert.deepEqual(await phones(user), [own]);
});

test('a new password quiets a phone with the old app as well', async () => {
  const { user, email, token } = await createUser('DevOldQuiet');
  await ring(token, newPhone());
  const s = await signIn(email, 'A');
  await post('auth/change-password', { currentPassword: 'password123', newPassword: 'changed-pass-1' }, s.token);
  assert.deepEqual(await phones(user), []);
});
