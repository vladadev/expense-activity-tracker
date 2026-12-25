const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer, stopTestServer, api, createUser } = require('./helpers');
const Event = require('../src/models/Event');

// Plans and income as the app uses them, with exactly what its forms send.
let mine;
let stranger;

before(async () => {
  await startTestServer();
  [mine, stranger] = await Promise.all([createUser('Planner'), createUser('Outsider')]);
});
after(stopTestServer);

const as = (who) => (method, path, body) => api(path, { method, body }, who.token);
const me = (...args) => as(mine)(...args);
const other = (...args) => as(stranger)(...args);

const plan = (more) => ({ title: 'Zubar', type: 'Plan', notes: '', date: '2026-11-10', startTime: null, reminderEnabled: false, reminderAt: null, ...more });
const addPlan = async (more) => {
  const res = await me('POST', '/api/events', plan(more));
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.event;
};
const titles = (res) => res.body.events.map((e) => e.title);

describe('plans', () => {
  test('a day reads all-day plans in their order, then the timed ones', async () => {
    await addPlan({ title: 'late', startTime: '18:00' });
    const a = await addPlan({ title: 'a' });
    const b = await addPlan({ title: 'b' });
    await addPlan({ title: 'early', startTime: '08:30' });
    assert.deepEqual(titles(await me('GET', '/api/events?date=2026-11-10')), ['a', 'b', 'early', 'late']);

    assert.equal((await me('PUT', '/api/events/reorder', { ids: [b._id, a._id] })).status, 200);
    assert.deepEqual(titles(await me('GET', '/api/events?date=2026-11-10')), ['b', 'a', 'early', 'late']);
    assert.deepEqual(titles(await me('GET', '/api/events?from=2026-11-01&to=2026-11-09')), []);
    assert.equal((await me('GET', '/api/events?from=2026-11-01&to=2026-11-30')).body.events.length, 4);
  });

  test('an edit changes what was sent and leaves the rest', async () => {
    const made = await addPlan({ date: '2026-11-11', notes: 'two\nlines', startTime: '10:00' });
    const moved = await me('PUT', `/api/events/${made._id}`, { date: '2026-11-12', startTime: null });
    assert.equal(moved.status, 200);
    const read = (await me('GET', `/api/events/${made._id}`)).body.event;
    assert.equal(read.date.slice(0, 10), '2026-11-12');
    assert.equal(read.startTime, null);
    assert.equal(read.title, 'Zubar');
    assert.equal(read.notes, 'two\nlines');
    assert.equal((await me('PUT', `/api/events/${made._id}`, { notes: '' })).body.event.notes, '');
  });

  test('a reminder set for another time rings again', async () => {
    const made = await addPlan({ date: '2026-11-13', reminderEnabled: true, reminderAt: '2026-11-13T08:00:00.000Z' });
    assert.equal(made.reminderAt, '2026-11-13T08:00:00.000Z');
    await Event.updateOne({ _id: made._id }, { reminderSent: true });
    const again = await me('PUT', `/api/events/${made._id}`, { reminderAt: '2026-11-13T09:00:00.000Z' });
    assert.equal(again.body.event.reminderSent, false);
  });

  test('a plan needs a title and a kind that exists', async () => {
    assert.equal((await me('POST', '/api/events', plan({ title: '' }))).status, 400);
    assert.equal((await me('POST', '/api/events', plan({ type: 'Nothing like it' }))).status, 400);
  });

  test('another household can neither see nor change it', async () => {
    const made = await addPlan({ date: '2026-11-14' });
    const path = `/api/events/${made._id}`;
    assert.equal((await other('GET', path)).status, 404);
    assert.equal((await other('PUT', path, { title: 'taken' })).status, 404);
    assert.equal((await other('DELETE', path)).status, 404);
    await other('PUT', '/api/events/reorder', { ids: [String(stranger.user.id), made._id] });
    const read = (await me('GET', path)).body.event;
    assert.equal(read.title, 'Zubar');
    assert.equal(read.order, 0);
    assert.equal((await me('DELETE', path)).status, 200);
    assert.equal((await me('GET', path)).status, 404);
  });
});

describe('income', () => {
  const add = async (more) => {
    const res = await me('POST', '/api/income', { amount: 1569.57, currency: 'RSD', description: '', date: '2026-10-31T21:15:00.000Z', ...more });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    return res.body.entry;
  };

  test('is saved, read by days with the last one in, corrected and removed', async () => {
    const made = await add();
    assert.equal(made.amount, 1569.57);
    const days = async (query) => (await me('GET', `/api/income${query}`)).body.entries.length;
    assert.equal(await days(''), 1);
    assert.equal(await days('?from=2026-10-01&to=2026-10-31'), 1);
    assert.equal(await days('?from=2026-10-01&to=2026-10-30'), 0);

    const path = `/api/income/${made._id}`;
    const edited = await me('PUT', path, { amount: 2000, currency: 'EUR', description: 'bonus', date: '2026-10-30T10:00:00.000Z' });
    assert.equal(edited.status, 200);
    assert.deepEqual([edited.body.entry.amount, edited.body.entry.currency, edited.body.entry.description], [2000, 'EUR', 'bonus']);
    assert.equal((await me('DELETE', path)).status, 200);
    assert.equal(await days(''), 0);
  });

  test('another household can neither see nor change it', async () => {
    const made = await add();
    const path = `/api/income/${made._id}`;
    assert.equal((await other('GET', path)).status, 404);
    assert.equal((await other('PUT', path, { amount: 1 })).status, 404);
    assert.equal((await other('DELETE', path)).status, 404);
    assert.equal((await me('GET', path)).body.entry.amount, 1569.57);
  });
});

test('savings and list items of another household cannot be removed', async () => {
  const saving = (await me('POST', '/api/savings', { type: 'together', direction: 'deposit', amount: 5 })).body.entry;
  const list = (await me('POST', '/api/categories', { name: 'Kuća', scope: 'todo' })).body.category;
  const item = (await me('POST', '/api/wishlist/items', { category: list._id, title: 'metla' })).body.item;
  for (const path of [`/api/savings/${saving._id}`, `/api/wishlist/items/${item._id}`]) {
    assert.equal((await other('DELETE', path)).status, 404, path);
    assert.equal((await me('GET', path)).status, 200, path);
    assert.equal((await me('DELETE', path)).status, 200, path);
    assert.equal((await me('GET', path)).status, 404, path);
  }
});
