const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { startTestServer, stopTestServer, api, createUser } = require('./helpers');
const SentWrite = require('../src/models/SentWrite');
const AuditLog = require('../src/models/AuditLog');

let me;
before(async () => {
  await startTestServer();
  await SentWrite.init();
  me = await createUser('Sent');
});
after(stopTestServer);

const send = (method, path, body, key, who = me) =>
  api(path, { method, body, headers: key ? { 'Idempotency-Key': key } : {} }, who.token);
const expense = (description) => ({ amount: 120, category: 'Hrana', type: 'personal', description });
const saved = async (description, who = me) =>
  (await api('/api/expenses', {}, who.token)).body.expenses.filter((e) => e.description === description);

test('sent twice, saved once, and answered the same both times', async () => {
  const key = randomUUID();
  const first = await send('POST', '/api/expenses', expense('twice'), key);
  const second = await send('POST', '/api/expenses', expense('twice'), key);
  assert.equal(first.status, 201);
  assert.equal(second.status, 201);
  assert.deepEqual(second.body, first.body);
  assert.equal((await saved('twice')).length, 1);

  await new Promise((r) => setTimeout(r, 300));
  const logged = await AuditLog.countDocuments({ household: me.user.household, entityId: first.body.expense._id });
  assert.equal(logged, 1, 'written down, and so announced, once');
});

test('sent eight times at the same moment, saved once', async () => {
  const key = randomUUID();
  const answers = await Promise.all(Array.from({ length: 8 }, () => send('POST', '/api/expenses', expense('at-once'), key)));
  assert.equal((await saved('at-once')).length, 1);
  assert.ok(answers.some((a) => a.status === 201));
  // 425 tells the phone to ask again later, not that anything was refused.
  assert.ok(answers.every((a) => a.status === 201 || a.status === 425), answers.map((a) => a.status).join());
});

test('without a key every request counts, as the installed app expects', async () => {
  await send('POST', '/api/expenses', expense('no-key'));
  await send('POST', '/api/expenses', expense('no-key'));
  assert.equal((await saved('no-key')).length, 2);
});

test('a key used for something else is refused, and nothing is saved', async () => {
  const key = randomUUID();
  await send('POST', '/api/expenses', expense('original'), key);
  const other = await send('POST', '/api/expenses', expense('different'), key);
  assert.equal(other.status, 422);
  assert.equal((await saved('different')).length, 0);
});

test('two people with the same key do not meet', async () => {
  const other = await createUser('SentOther');
  const key = randomUUID();
  const mine = await send('POST', '/api/expenses', expense('same-key'), key);
  const theirs = await send('POST', '/api/expenses', expense('same-key'), key, other);
  assert.equal(theirs.status, 201);
  assert.notEqual(theirs.body.expense._id, mine.body.expense._id);
});

test('the same key does not reach across households', async () => {
  const second = (await send('POST', '/api/households', { name: 'Second' })).body.household.id;
  const key = randomUUID();
  const at = (household) =>
    api('/api/expenses', { method: 'POST', body: expense('two-homes'), headers: { 'Idempotency-Key': key, 'X-Household-Id': String(household) } }, me.token);
  assert.equal((await at(me.user.household)).status, 201);
  assert.equal((await at(second)).status, 422);
});

test('a refused request can be sent again', async () => {
  const key = randomUUID();
  assert.equal((await send('POST', '/api/expenses', { amount: 1 }, key)).status, 400);
  assert.equal((await send('POST', '/api/expenses', expense('after-refusal'), key)).status, 201);
});

test('deleting twice answers the same as deleting once', async () => {
  const { body } = await send('POST', '/api/expenses', expense('to-delete'));
  const key = randomUUID();
  const path = `/api/expenses/${body.expense._id}`;
  assert.equal((await send('DELETE', path, undefined, key)).status, 200);
  assert.equal((await send('DELETE', path, undefined, key)).status, 200);
});

test('one still being worked on says later; one abandoned long ago is taken over', async () => {
  const key = randomUUID();
  const body = expense('abandoned');
  await send('POST', '/api/expenses', body, key);
  const [{ _id }] = await saved('abandoned');
  await send('DELETE', `/api/expenses/${_id}`);
  // As a server that stopped half way would have left it.
  await SentWrite.updateOne({ user: me.user.id, key }, { status: null, body: null, startedAt: new Date() });
  assert.equal((await send('POST', '/api/expenses', body, key)).status, 425);
  await SentWrite.updateOne({ user: me.user.id, key }, { startedAt: new Date(Date.now() - 2 * 60 * 1000) });
  assert.equal((await send('POST', '/api/expenses', body, key)).status, 201);
  assert.equal((await saved('abandoned')).length, 1);
});

test('a key that is not one is refused', async () => {
  for (const key of ['short', 'x'.repeat(200), 'has spaces in the middle of it']) {
    assert.equal((await send('POST', '/api/expenses', expense('bad-key'), key)).status, 400, key);
  }
  assert.equal((await saved('bad-key')).length, 0);
});

const list = async () => (await send('POST', '/api/categories', { scope: 'wishlist', name: `List ${randomUUID().slice(0, 8)}` })).body.category._id;
for (const [path, body] of [
  ['/api/income', async () => ({ amount: 10, description: 'x' })],
  ['/api/savings', async () => ({ amount: 10, type: 'together', direction: 'deposit' })],
  ['/api/events', async () => ({ title: 'x', type: 'Plan', date: '2026-12-30' })],
  ['/api/categories', async () => ({ scope: 'expense', name: `C ${randomUUID().slice(0, 8)}` })],
  ['/api/wishlist/items', async () => ({ title: 'x', category: await list() })],
]) {
  test(`${path} keeps to it too`, async () => {
    const [payload, key] = [await body(), randomUUID()];
    const first = await send('POST', path, payload, key);
    const second = await send('POST', path, payload, key);
    assert.equal(first.status, 201, JSON.stringify(first.body));
    assert.deepEqual(second, first);
  });
}

test('kept for eight days, one more than the phone keeps trying', async () => {
  const indexes = await SentWrite.collection.indexes();
  assert.ok(indexes.some((i) => i.expireAfterSeconds === 8 * 24 * 60 * 60));
  assert.ok(indexes.some((i) => i.unique && i.key.user === 1 && i.key.key === 1));
});
