const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer, stopTestServer, api, createUser, removeLater } = require('./helpers');
const { outbox } = require('../src/utils/mailer');
const { DEFAULT_EXPENSE_CATEGORIES } = require('../src/config/categories');
const User = require('../src/models/User');

before(startTestServer);
after(async () => {
  // Whatever a failing run leaves on Object.prototype must not reach the
  // teardown, or the failure would show up as something else entirely.
  for (const key of Object.keys(Object.prototype)) delete Object.prototype[key];
  await stopTestServer();
});

const DAY = '2026-12-01';

async function spend(user, amount) {
  const saved = await api('/api/savings', { method: 'POST', body: { type: 'personal', direction: 'deposit', amount } }, user.token);
  assert.equal(saved.status, 201);
  const spent = await api(
    '/api/expenses',
    { method: 'POST', body: { amount, category: DEFAULT_EXPENSE_CATEGORIES[0], type: 'personal', date: DAY } },
    user.token
  );
  assert.equal(spent.status, 201);
}

const readAll = (user) =>
  Promise.all(
    ['/api/savings/summary', `/api/stats/${DAY}`, `/api/stats/range/${DAY}/${DAY}`].map((path) => api(path, {}, user.token))
  );

describe('a name that is also a property of every object', () => {
  // Straight into the database, because registration refuses these: an
  // account made before that rule must not be able to do any harm either.
  for (const name of ['__proto__', 'constructor', 'toString']) {
    test(`"${name}" changes nothing for another household`, async () => {
      const victim = await createUser('Victim');
      await spend(victim, 100);
      const hostile = await createUser('Hostile');
      await User.updateOne({ _id: hostile.user.id }, { name });
      await spend(hostile, 777);

      const own = await readAll(hostile);
      assert.deepEqual(own.map((r) => r.status), [200, 200, 200], 'their own screens still open');
      assert.deepEqual(Object.entries(own[0].body.personal), [[name, { RSD: 777 }]], 'their own savings are right');
      assert.equal(Object.entries(own[1].body.byCurrency.RSD.byOwner)[0][1].total, 777);

      const [savings, day, range] = await readAll(victim);
      assert.deepEqual(savings.body, { personal: { Victim: { RSD: 100 } }, together: {} });
      for (const stats of [day, range]) {
        assert.equal(stats.status, 200);
        assert.deepEqual(stats.body.byCurrency.RSD.byOwner, { Victim: { total: 100, personal: 100, together: 0 } });
      }
      assert.deepEqual(Object.keys(Object.prototype), [], 'nothing was written onto every object');
    });
  }
});

describe('names that are refused', () => {
  const BAD = ['__proto__', 'constructor', 'prototype', ' __proto__ ', 'line\nbreak', 'nul\u0000', 'flip\u202Eped', 'x'.repeat(61)];

  test('for an account', async () => {
    for (const name of BAD) {
      const email = `bad-name-${Date.now()}@test.invalid`;
      removeLater(email);
      const res = await api('/api/auth/register', { method: 'POST', body: { format: 2, name, email, password: 'password123' } });
      assert.equal(res.status, 400, JSON.stringify(name));
    }
  });

  test('for a household and a category, new or renamed', async () => {
    const { token } = await createUser('Namer');
    const made = await api('/api/categories', { method: 'POST', body: { name: 'Kuca', scope: 'wishlist' } }, token);
    assert.equal(made.status, 201);
    for (const name of [...BAD, { $ne: null }, 7]) {
      const label = JSON.stringify(name);
      assert.equal((await api('/api/households', { method: 'POST', body: { name } }, token)).status, 400, `household ${label}`);
      assert.equal((await api('/api/categories', { method: 'POST', body: { name, scope: 'wishlist' } }, token)).status, 400, `category ${label}`);
      assert.equal(
        (await api(`/api/categories/${made.body.category._id}`, { method: 'PUT', body: { name } }, token)).status,
        400,
        `rename ${label}`
      );
    }
  });

  test('ordinary names, accents and emoji are fine', async () => {
    const { token, user } = await createUser('Accents');
    await User.updateOne({ _id: user.id }, { name: 'Đorđe Živković' });
    assert.equal((await api('/api/savings/summary', {}, token)).status, 200);
    for (const name of ['Za stan 🏡', '👨‍👩‍👧 Porodica', "Ana's list", 'x'.repeat(60)]) {
      assert.equal((await api('/api/categories', { method: 'POST', body: { name, scope: 'todo' } }, token)).status, 201, name);
    }
  });
});

test('a made-up mail language neither fails nor gives away who has an account', async () => {
  for (const lang of ['__proto__', 'constructor', 'toString', 'xx', { a: 1 }]) {
    const { email } = await createUser('Lang');
    const res = await api('/api/auth/forgot-password', { method: 'POST', body: { email, lang } });
    assert.equal(res.status, 200, JSON.stringify(lang));
    const mail = outbox.findLast((m) => m.to === email);
    assert.match(mail.text, /\d{6}/, 'the mail still carries the code');
  }
});
