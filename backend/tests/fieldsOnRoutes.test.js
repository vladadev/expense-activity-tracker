const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer, stopTestServer, api, createUser } = require('./helpers');

// That every route applies the rules in utils/fields, and that a refusal
// changes nothing. The rules themselves are tested in fields.test.js.
let baseUrl;
let me;
let list;

before(async () => {
  ({ baseUrl } = await startTestServer());
  me = await createUser('Fields');
  list = (await send('POST', '/api/categories', { name: 'Za stan', scope: 'wishlist' })).body.category;
});
after(stopTestServer);

const send = (method, path, body) => api(path, { method, body }, me.token);
const longer = (n) => 'a'.repeat(n + 1);
const DAY = '2026-12-01';

const ROUTES = {
  '/api/expenses': {
    good: () => ({ amount: 10, category: 'Hrana', type: 'personal', description: 'x', date: DAY }),
    bad: { amount: [0, 1.234, 1e10, '12', true], description: [longer(500), 5], date: ['2026-02-31', '1995-01-01', 5], category: [['Hrana'], 5] },
    all: 'expenses',
    one: 'expense',
  },
  '/api/income': {
    good: () => ({ amount: 10, description: 'x', date: DAY }),
    bad: { amount: [0, 1.234, 1e10, '12'], description: [longer(500), ['x']], date: ['2026-13-01', '2150-01-01'] },
    all: 'entries',
    one: 'entry',
  },
  '/api/savings': {
    good: () => ({ amount: 10, type: 'together', direction: 'deposit', description: 'x', date: DAY }),
    bad: { amount: [0, 1.234, 1e10, '12'], description: [longer(500), 5], date: ['2026-02-31'] },
    all: 'entries',
    one: 'entry',
  },
  '/api/events': {
    good: () => ({ title: 'x', type: 'Plan', notes: '', date: DAY, startTime: '10:00', reminderEnabled: true, reminderAt: `${DAY}T08:00:00.000Z` }),
    bad: {
      title: [longer(200), ['x']],
      type: [['Plan']],
      notes: [longer(2000), 5],
      date: ['2026-02-31', '1850-01-01'],
      startTime: ['25:00', 10],
      reminderEnabled: ['no', 1],
      reminderAt: ['soon'],
    },
    all: 'events',
    one: 'event',
  },
  '/api/wishlist/items': {
    good: () => ({ category: list._id, title: 'x', price: 10, currency: 'RSD', link: 'www.x.rs', notes: '', reminderEnabled: false, reminderAt: null }),
    bad: {
      category: ['temp-1', 5],
      title: [longer(200), 5],
      price: [-1, 1.234, 1e10, '12'],
      link: ['javascript:x', 'file:///x', longer(2000)],
      notes: [longer(2000)],
      reminderEnabled: ['no'],
      reminderAt: ['soon'],
    },
    all: 'items',
    one: 'item',
  },
};

const isRefused = (res, field, what) => {
  assert.equal(res.status, 400, what);
  assert.equal(res.body.code, 'INVALID', what);
  assert.equal(res.body.field, field, what);
};

for (const [path, { good, bad, all, one }] of Object.entries(ROUTES)) {
  test(`${path} takes what fits and nothing else, new or edited`, async () => {
    const made = await send('POST', path, good());
    assert.equal(made.status, 201, JSON.stringify(made.body));
    const at = `${path}/${made.body[one]._id}`;
    const read = async () => (await send('GET', at)).body[one];
    const before = await read();

    const tries = Object.entries(bad).flatMap(([field, values]) => values.map((value) => [field, value]));
    await Promise.all(
      tries.map(async ([field, value]) => {
        const what = `${field}: ${String(JSON.stringify(value)).slice(0, 40)}`;
        isRefused(await send('POST', path, { ...good(), [field]: value }), field, `new, ${what}`);
        isRefused(await send('PUT', at, { [field]: value }), field, `edit, ${what}`);
      })
    );
    assert.equal((await send('GET', path)).body[all].length, 1, 'nothing was added');
    assert.deepEqual(await read(), before, 'nothing was changed');
    if (path !== '/api/wishlist/items') assert.equal((await send('PUT', at, { ...good() })).status, 200);
  });
}

test('an amount without end does not get in, and the sums stay sums', async () => {
  const res = await fetch(`${baseUrl}/api/savings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${me.token}` },
    body: '{"type":"together","direction":"deposit","amount":1e400}',
  });
  assert.equal(res.status, 400);
  assert.equal((await res.json()).why, 'large');
  assert.equal(typeof (await send('GET', '/api/savings/summary')).body.together.RSD, 'number');
});

test('a field nobody asked for changes nothing and is not a reason to refuse', async () => {
  const res = await send('POST', '/api/expenses', {
    amount: 11,
    category: 'Hrana',
    type: 'personal',
    owner: '6b2dd36b02249399dc4ad116',
    household: '6b2dd36b02249399dc4ad116',
    fromNewerApp: { a: 1 },
  });
  assert.equal(res.status, 201);
  assert.equal(res.body.expense.owner, me.user.id);
  assert.notEqual(res.body.expense.household, '6b2dd36b02249399dc4ad116');
});

// The other person can delete a category while this one is still in a form.
test('what is chosen but no longer there says so', async () => {
  const gone = '6b2dd36b02249399dc4ad116';
  const why = async (method, path, body) => {
    const res = await send(method, path, body);
    assert.equal(res.status, 400, JSON.stringify(res.body));
    assert.equal(res.body.code, 'INVALID');
    return res.body.why;
  };
  for (const [path, body, one] of [
    ['/api/expenses', { amount: 1, category: 'Hrana', type: 'personal' }, 'expense'],
    ['/api/events', { title: 'x', type: 'Plan', date: DAY }, 'event'],
    ['/api/wishlist/items', { category: list._id, title: 'x' }, 'item'],
  ]) {
    const field = one === 'event' ? 'type' : 'category';
    const old = one === 'item' ? gone : 'Nema je više';
    const made = (await send('POST', path, body)).body[one];
    const expected = one === 'item' ? 'list' : 'category';
    assert.equal(await why('POST', path, { ...body, [field]: old }), expected, path);
    assert.equal(await why('PUT', `${path}/${made._id}`, { [field]: old }), expected, path);
  }
  assert.equal(await why('POST', '/api/categories', { name: 'a'.repeat(61), scope: 'expense' }), 'name');
  assert.equal(await why('PUT', `/api/categories/${list._id}`, { name: '__proto__' }), 'name');
});

test('a refused entry can be corrected and sent again under its own number', async () => {
  const headers = { 'Idempotency-Key': `corrected-${process.pid}-${Date.now()}` };
  const post = (amount) => api('/api/income', { method: 'POST', headers, body: { amount, date: DAY } }, me.token);
  isRefused(await post(0), 'amount');
  const saved = await post(7);
  assert.equal(saved.status, 201);
  assert.equal((await post(7)).body.entry._id, saved.body.entry._id, 'and still only once');
});

describe('orders', () => {
  for (const path of ['/api/events/reorder', '/api/categories/reorder', '/api/wishlist/items/reorder']) {
    test(`${path} takes a list of ids of a sensible length`, async () => {
      for (const ids of [undefined, [], 'x', ['temp-1234567'], [{ a: 1 }], Array(1001).fill(list._id)]) {
        isRefused(await send('PUT', path, { ids }), 'ids', JSON.stringify(ids)?.slice(0, 40));
      }
      assert.equal((await send('PUT', path, { ids: [list._id] })).status, 200);
    });
  }
});

test('a list keeps its look, and only within another list', async () => {
  const at = `/api/categories/${list._id}`;
  for (const [field, value] of [['parent', 5], ['parent', 'temp-1'], ['icon', ['home']], ['color', ['#aabbcc']]]) {
    isRefused(await send('PUT', at, { [field]: value }), field, field);
    isRefused(await send('POST', '/api/categories', { name: 'Nova', scope: 'wishlist', [field]: value }), field, field);
  }
  assert.equal((await send('PUT', at, { icon: 'home', color: '#aabbcc', parent: null })).status, 200);
});

describe('reading', () => {
  test('days that do not exist are refused', async () => {
    for (const path of ['/api/expenses?date=soon', '/api/expenses?from=2026-02-31', '/api/income?to=x', '/api/savings?from=x', '/api/events?date=2026-13-01', '/api/stats/today', '/api/stats/range/2026-01-01/x']) {
      const res = await send('GET', path);
      assert.equal(res.status, 400, path);
      assert.equal(res.body.why, 'date', path);
    }
  });

  test('the same thing asked twice, or as something else than text, is refused', async () => {
    for (const path of ['/api/wishlist/items?category[a]=1', '/api/expenses?from=2026-01-01&from=2026-01-02', '/api/categories?scope[]=expense', '/api/events?date[a]=1']) {
      isRefused(await send('GET', path), 'query', path);
    }
  });

  test('a list filter is an id', async () => {
    isRefused(await send('GET', '/api/wishlist/items?category=x'), 'category');
    assert.equal((await send('GET', `/api/wishlist/items?category=${list._id}`)).status, 200);
  });

  test('everything the app asks for today still answers', async () => {
    for (const path of ['/api/expenses?from=2000-01-01&to=2026-12-31', '/api/expenses?date=2026-12-01', '/api/expenses?from=2026-12-01', '/api/events?from=2026-11-01&to=2027-01-31', '/api/stats/2026-12-01', '/api/stats/range/2026-01-01/2026-12-31', '/api/audit-log?limit=200&members=1', '/api/notifications?limit=100&members=1']) {
      assert.equal((await send('GET', path)).status, 200, path);
    }
  });

  test('the daily figures cover a year at most', async () => {
    const res = await send('GET', '/api/stats/range/2020-01-01/2026-12-31');
    assert.equal(res.status, 400);
    assert.equal(res.body.why, 'date');
  });
});
