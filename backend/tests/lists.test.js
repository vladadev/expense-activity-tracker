const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { startTestServer, stopTestServer, api, createUser } = require('./helpers');
const { DEFAULT_CURRENCY } = require('../src/config/categories');

before(startTestServer);
after(stopTestServer);

// The list routes read plain objects instead of Mongoose documents, which is
// faster and must be invisible to the app. The one place it would show: a
// record saved before a field existed. A document filled in the schema's
// default; a plain object does not, unless it is put back.

async function householdOf(token) {
  const res = await api('/api/households', {}, token);
  return new mongoose.Types.ObjectId(String(res.body.households[0].id));
}

describe('lists read lean look the same as before', () => {
  test('a record saved without a field still comes back with its default', async () => {
    const { token, user } = await createUser('LeanDefaults');
    const household = await householdOf(token);
    const date = new Date('2026-03-14T00:00:00.000Z');
    // Straight into the collection, past Mongoose, the way an old record sits
    // in the database: no currency, no description.
    await mongoose.connection.db.collection('expenses').insertOne({
      household,
      owner: new mongoose.Types.ObjectId(String(user.id)),
      date,
      amount: 700,
      category: 'Old',
      type: 'personal',
    });

    const list = await api('/api/expenses', {}, token);
    assert.equal(list.status, 200);
    const old = list.body.expenses.find((e) => e.category === 'Old');
    assert.ok(old, 'the old record is listed');
    assert.equal(old.currency, DEFAULT_CURRENCY);
    assert.equal(old.description, '');

    const day = await api('/api/stats/2026-03-14', {}, token);
    assert.equal(day.status, 200);
    assert.equal(day.body.byCurrency[DEFAULT_CURRENCY].total, 700);
  });

  test('the owner still comes with a name', async () => {
    const { token } = await createUser('LeanOwner');
    const cats = await api('/api/categories?scope=expense', {}, token);
    await api(
      '/api/expenses',
      { method: 'POST', body: { amount: 10, category: cats.body.categories[0].name, type: 'personal' } },
      token
    );
    const entry = await api(
      '/api/income',
      { method: 'POST', body: { amount: 50, date: '2026-03-01', description: 'pay' } },
      token
    );
    assert.equal(entry.status, 201, JSON.stringify(entry.body));

    const expenses = await api('/api/expenses', {}, token);
    assert.equal(expenses.body.expenses[0].owner.name, 'LeanOwner');
    const income = await api('/api/income', {}, token);
    assert.equal(income.body.entries[0].owner.name, 'LeanOwner');
  });
});
