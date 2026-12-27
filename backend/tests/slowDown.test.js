const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer, stopTestServer, api, createUser, bring, uniqueEmail } = require('./helpers');
const Attempt = require('../src/models/Attempt');
const { FREE, pauseFor, take, forgive } = require('../src/utils/slowDown');

before(startTestServer);
after(stopTestServer);

const signIn = (email, password) => api('/api/auth/login', { method: 'POST', body: { format: 2, email, password } });
const join = (user, code) => api('/api/households/join', { method: 'POST', body: { code, format: 2 } }, user.token);
// As if the pause had been sat out.
const pauseOver = (key) => Attempt.updateOne({ _id: key }, { until: new Date(Date.now() - 1) });

describe('how long the pause is', () => {
  test('nothing for the first four, then a minute, doubling, a quarter of an hour at most', () => {
    assert.equal(FREE, 5);
    assert.deepEqual([1, 4, 5, 6, 7, 8, 9, 50].map(pauseFor), [0, 0, 60, 120, 240, 480, 900, 900]);
  });

  test('tries that arrive together are counted one by one', async () => {
    const key = `test:${uniqueEmail('together')}`;
    const waits = await Promise.all(Array.from({ length: 20 }, () => take(key)));
    assert.equal(waits.filter((w) => w === 0).length, FREE);
    assert.ok(waits.filter((w) => w > 0).every((w) => w > 50 && w <= 60));
    await forgive(key);
  });

  test('the next one after a pause makes a longer one', async () => {
    const key = `test:${uniqueEmail('longer')}`;
    for (let i = 0; i < FREE; i++) assert.equal(await take(key), 0);
    assert.ok((await take(key)) > 0);
    await pauseOver(key);
    assert.equal(await take(key), 0, 'one try');
    const wait = await take(key);
    assert.ok(wait > 110 && wait <= 120, `${wait}`);
    await forgive(key);
    assert.equal(await take(key), 0, 'a right one clears it');
    await forgive(key);
  });

  test('it is forgotten after a while', async () => {
    const key = `test:${uniqueEmail('forgotten')}`;
    for (let i = 0; i < FREE; i++) await take(key);
    await Attempt.updateOne({ _id: key }, { until: new Date(Date.now() - 2000), forgetAt: new Date(Date.now() - 1000) });
    for (let i = 0; i < FREE; i++) assert.equal(await take(key), 0, `try ${i + 1}`);
    assert.ok((await take(key)) <= 60);
    await forgive(key);
  });
});

describe('signing in', () => {
  test('after five wrong passwords even the right one waits, and then works', async () => {
    const user = await createUser('SlowSign');
    for (let i = 0; i < FREE; i++) assert.equal((await signIn(user.email, 'wrong-one')).status, 401);
    const held = await signIn(user.email, 'password123');
    assert.equal(held.status, 429);
    assert.equal(held.body.code, 'SLOW_DOWN');
    assert.ok(held.body.retryAfter > 50 && held.body.retryAfter <= 60);
    assert.ok(held.body.error);

    assert.equal((await api('/api/expenses', {}, user.token)).status, 200, 'a phone already signed in notices nothing');

    await Attempt.updateMany({ about: 'login', until: { $ne: null } }, { until: new Date(Date.now() - 1) });
    assert.equal((await signIn(user.email, 'password123')).status, 200);
    for (let i = 0; i < FREE; i++) assert.equal((await signIn(user.email, 'wrong-one')).status, 401, 'counted from the start');
  });

  test('an address with no account is treated the same, so it gives nothing away', async () => {
    const email = uniqueEmail('nobody');
    for (let i = 0; i < FREE; i++) assert.equal((await signIn(email, 'wrong-one')).status, 401);
    assert.equal((await signIn(email, 'wrong-one')).status, 429);
  });

  test('neither the email nor the address on the internet is written down', async () => {
    const email = uniqueEmail('private');
    await signIn(email, 'wrong-one');
    const kept = JSON.stringify(await Attempt.find({ about: 'login' }).lean());
    assert.ok(!kept.includes(email) && !kept.includes('127.0.0.1') && !kept.includes('::'));
  });
});

describe('changing the password', () => {
  test('the current one cannot be guessed at without pauses', async () => {
    const user = await createUser('SlowChange');
    const change = (currentPassword) =>
      api('/api/auth/change-password', { method: 'POST', body: { currentPassword, newPassword: 'brand-new-one' } }, user.token);
    for (let i = 0; i < FREE; i++) assert.equal((await change('wrong-one')).status, 401);
    assert.equal((await change('password123')).status, 429);
  });
});

describe('joining', () => {
  test('codes cannot be tried one after another', async () => {
    const guest = await createUser('SlowGuest');
    for (let i = 0; i < FREE; i++) assert.equal((await join(guest, `ZZZZZZZZZ${i + 2}`)).status, 404);
    const held = await join(guest, 'ZZZZZZZZZZ');
    assert.equal(held.status, 429);
    assert.ok(held.body.retryAfter > 0);
  });

  // Anybody can make a good code, in a household of their own.
  test('using a good code of one\'s own does not wipe out the wrong ones', async () => {
    const guest = await createUser('TrickGuest');
    for (let i = 0; i < FREE - 1; i++) assert.equal((await join(guest, `ZZZZZZZZZ${i + 2}`)).status, 404);
    const own = await api('/api/households/invite', { method: 'POST', body: { format: 2 } }, guest.token);
    assert.equal((await join(guest, own.body.inviteCode)).status, 409);
    assert.equal((await join(guest, 'ZZZZZZZZZ9')).status, 404);
    assert.equal((await join(guest, 'ZZZZZZZZZ9')).status, 429);
  });

  test('good codes are not counted against anybody', async () => {
    const guest = await createUser('ManyGuest');
    for (let i = 0; i < FREE + 1; i++) {
      const host = await createUser(`ManyHost${i}`);
      await bring(host.token, guest.token);
    }
  });
});
