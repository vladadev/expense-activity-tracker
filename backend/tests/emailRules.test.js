const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { startTestServer, stopTestServer, api, createUser, removeLater, signUp } = require('./helpers');

before(startTestServer);
after(async () => {
  mongoose.set('debug', false);
  await stopTestServer();
});

const post = (path, body, token) => api(path, { method: 'POST', body }, token);
const long = `${'a'.repeat(250)}@b.co`;
const BAD = [
  'a,b@test.invalid', 'a;b@test.invalid', 'a:b@test.invalid', '(a)@test.invalid', '"a"@test.invalid',
  'a<b>@test.invalid', 'a@b@test.invalid', '[a]@test.invalid', 'a\\b@test.invalid', 'a b@test.invalid',
  'a@test', '', long, `${':'.repeat(40000)}@b.co`,
];

test('an address that is not one is refused on every route, without asking the database', async () => {
  const asked = [];
  mongoose.set('debug', (collection, method) => {
    // Indexes are built on connecting, not because of a request.
    if (method !== 'createIndex') asked.push(`${collection}.${method}`);
  });
  for (const email of BAD) {
    const label = email.slice(0, 30);
    removeLater(email);
    const form = { format: 2, name: 'Bad', email, password: 'long enough for this' };
    assert.equal((await post('/api/auth/register/start', form)).status, 400, `sign up ${label}`);
    assert.equal((await post('/api/auth/register/finish', { ...form, code: '123456' })).status, 400, `the code ${label}`);
    assert.equal((await post('/api/auth/forgot-password', { email })).status, 400, `forgot ${label}`);
    assert.equal((await post('/api/auth/reset-password', { format: 2, email, code: '123456', password: 'password123' })).status, 400, `reset ${label}`);
    // Login keeps its one answer for everything that is not a right pair.
    const login = await post('/api/auth/login', { format: 2, email, password: 'password123' });
    assert.ok([400, 401].includes(login.status), `login ${label}`);
  }
  mongoose.set('debug', false);
  assert.deepEqual(asked, []);
});

test('ordinary addresses still work, with capitals and stray spaces', async () => {
  const stamp = Date.now();
  for (const local of ['ime.prezime', 'ime+kuca', "o'brien", 'a_b-c', 'đorđe']) {
    const email = `${local}-${stamp}@test.invalid`;
    removeLater(email);
    const made = await signUp({ name: 'Fine', email: `  ${email.toUpperCase()} `, password: 'long enough for this' });
    assert.equal(made.status, 201, email);
    assert.equal(made.body.user.email, email);
    assert.equal((await post('/api/auth/login', { format: 2, email: ` ${email}`, password: 'long enough for this' })).status, 200, email);
  }
});

test('a password over 128 characters cannot be set', async () => {
  const tooLong = 'x'.repeat(129);
  const { token, email } = await createUser('LongPass');
  const another = `long-${Date.now()}@test.invalid`;
  removeLater(another);
  assert.equal((await signUp({ name: 'L', email: another, password: tooLong })).status, 400);
  assert.equal((await post('/api/auth/reset-password', { format: 2, email, code: '123456', password: tooLong })).body.error, 'Password must be at most 128 characters');
  const changed = await post('/api/auth/change-password', { currentPassword: 'password123', newPassword: tooLong }, token);
  assert.equal(changed.status, 400);
  const fits = await post('/api/auth/change-password', { currentPassword: 'password123', newPassword: 'x'.repeat(128) }, token);
  assert.equal(fits.status, 200);
});
