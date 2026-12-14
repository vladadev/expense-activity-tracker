const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { startTestServer, stopTestServer, api, createUser } = require('./helpers');
const Expense = require('../src/models/Expense');
const Income = require('../src/models/Income');
const Savings = require('../src/models/Savings');
const WishlistItem = require('../src/models/WishlistItem');
const { setPushTransport } = require('../src/utils/actionPush');
const { DEFAULT_EXPENSE_CATEGORIES } = require('../src/config/categories');

before(startTestServer);
after(() => {
  if (typeof setPushTransport === 'function') setPushTransport(null);
  return stopTestServer();
});

// A notification can be tapped to open what it is about. The phone needs to
// read that one record, and a push needs to say which record it was.

async function householdOf(token) {
  const res = await api('/api/households', {}, token);
  return res.body.households[0].id;
}

// The push goes out after the response, fire-and-forget; wait for it.
async function waitFor(check, ms = 3000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (check()) return true;
    await new Promise((r) => setTimeout(r, 25));
  }
  return check();
}

async function pairIn(ownerToken, partnerToken, household) {
  const invite = await api('/api/households/invite', { method: 'POST', headers: { 'X-Household-Id': String(household) } }, ownerToken);
  assert.equal(invite.status, 200, JSON.stringify(invite.body));
  const joined = await api('/api/households/join', { method: 'POST', body: { code: invite.body.inviteCode } }, partnerToken);
  assert.equal(joined.status, 200, JSON.stringify(joined.body));
}

describe('one record by id', () => {
  test('expenses, income, savings and list items can be read one at a time, only in their household', async () => {
    const mine = await createUser('OneRecord');
    const other = await createUser('Stranger');
    const household = await householdOf(mine.token);
    const owner = new mongoose.Types.ObjectId(String(mine.user.id));

    const date = new Date();
    const expense = await Expense.create({ household, owner, date, amount: 900, category: 'Pokloni', type: 'personal' });
    const income = await Income.create({ household, owner, date, amount: 180000, currency: 'RSD' });
    const savings = await Savings.create({ household, owner, date, type: 'personal', direction: 'deposit', amount: 5000, currency: 'RSD' });
    const item = await WishlistItem.create({ household, addedBy: owner, category: new mongoose.Types.ObjectId(), title: 'Mleko' });

    const cases = [
      ['/api/expenses/', expense, 'expense'],
      ['/api/income/', income, 'entry'],
      ['/api/savings/', savings, 'entry'],
      ['/api/wishlist/items/', item, 'item'],
    ];
    for (const [path, doc, key] of cases) {
      const res = await api(path + doc._id, {}, mine.token);
      assert.equal(res.status, 200, `${path} answers its own household`);
      assert.equal(String(res.body[key]._id), String(doc._id), `${path} returns the record under "${key}"`);

      const stranger = await api(path + doc._id, {}, other.token);
      assert.equal(stranger.status, 404, `${path} does not answer another household`);
    }

    await Expense.deleteOne({ _id: expense._id });
    assert.equal((await api('/api/expenses/' + expense._id, {}, mine.token)).status, 404, 'a deleted record is 404');
    assert.equal((await api('/api/expenses/not-an-id', {}, mine.token)).status, 404, 'a malformed id is 404, not 500');
  });
});

describe('a push says what it is about', () => {
  test('the partner push carries the record, and reaches a member of a second household', async () => {
    const owner = await createUser('PushOwner');
    const partner = await createUser('PushPartner');
    // A second household of the owner's: the partner's own first household
    // is a different one, which is the case that used to reach nobody.
    const made = await api('/api/households', { method: 'POST', body: { name: 'Vikendica' } }, owner.token);
    assert.equal(made.status, 201);
    const household = made.body.household.id;
    await pairIn(owner.token, partner.token, household);

    const partnerPush = `ExponentPushToken[partner-${Date.now()}]`;
    assert.equal((await api('/api/push-token', { method: 'POST', body: { expoPushToken: partnerPush } }, partner.token)).status, 200);
    const ownerPush = `ExponentPushToken[owner-${Date.now()}]`;
    assert.equal((await api('/api/push-token', { method: 'POST', body: { expoPushToken: ownerPush } }, owner.token)).status, 200);

    const sent = [];
    setPushTransport(async (message) => sent.push(message));

    const created = await api(
      '/api/expenses',
      { method: 'POST', headers: { 'X-Household-Id': String(household) }, body: { amount: 900, category: DEFAULT_EXPENSE_CATEGORIES[0], type: 'personal' } },
      owner.token
    );
    assert.equal(created.status, 201, JSON.stringify(created.body));

    assert.ok(await waitFor(() => sent.some((m) => m.to === partnerPush)), 'the partner got a push');
    const push = sent.find((m) => m.to === partnerPush);
    assert.deepEqual(push.data, {
      entityType: 'expense',
      entityId: String(created.body.expense._id),
      household: String(household),
      action: 'create',
    });
    assert.ok(!sent.some((m) => m.to === ownerPush), 'the one who did it gets nothing');
  });
});
