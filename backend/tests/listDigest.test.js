const { test, before, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer, stopTestServer, api, createUser } = require('./helpers');
const { setPushTransport, flushPendingListActivity } = require('../src/utils/actionPush');
const User = require('../src/models/User');
const AuditLog = require('../src/models/AuditLog');

before(startTestServer);
after(stopTestServer);
afterEach(() => setPushTransport(null));

const inHousehold = (id) => ({ 'X-Household-Id': String(id) });

async function pair(host, guest) {
  const invite = await api('/api/households/invite', { method: 'POST' }, host.token);
  const joined = await api('/api/households/join', { method: 'POST', body: { code: invite.body.inviteCode } }, guest.token);
  assert.equal(joined.status, 200);
}

async function addItem(user, household, title) {
  const list = await api(
    '/api/categories',
    { method: 'POST', headers: inHousehold(household), body: { name: `List for ${title}`, scope: 'wishlist' } },
    user.token
  );
  const item = await api(
    '/api/wishlist/items',
    { method: 'POST', headers: inHousehold(household), body: { category: list.body.category._id, title } },
    user.token
  );
  assert.equal(item.status, 201);
  // The answer does not wait for the audit entry, nor for the digest that is
  // started right after it. Without this the flush could run too early and the
  // test would pass for the wrong reason.
  for (let i = 0; i < 100; i += 1) {
    if (await AuditLog.exists({ entityType: 'wishlistItem', entityId: String(item.body.item._id) })) break;
    await new Promise((resolve) => setTimeout(resolve, 30));
  }
  await new Promise((resolve) => setTimeout(resolve, 150));
}

async function twoHouseholdsOnePerson() {
  const a = await createUser('HostA');
  const b = await createUser('HostB');
  const both = await createUser('InBoth');
  await pair(a, both);
  await pair(b, both);
  const tokens = {};
  for (const [key, host] of Object.entries({ a, b })) {
    tokens[key] = `ExponentPushToken[digest-${key}-${Date.now()}]`;
    await User.updateOne({ _id: host.user.id }, { expoPushToken: tokens[key] });
  }
  const sent = [];
  setPushTransport(async (message) => sent.push(message));
  return { a, b, both, tokens, sent };
}

test('items added in two households make two digests, each for its own members', async () => {
  const { a, b, both, tokens, sent } = await twoHouseholdsOnePerson();
  await addItem(both, a.user.household, 'only for A');
  await addItem(both, b.user.household, 'only for B');
  await flushPendingListActivity();

  const seen = sent.map((m) => [m.to, m.body, m.data.household]).sort();
  assert.deepEqual(
    seen,
    [
      [tokens.a, 'only for A', String(a.user.household)],
      [tokens.b, 'only for B', String(b.user.household)],
    ].sort()
  );
});

test('someone who left while the digest was waiting does not get it', async () => {
  const { a, both, tokens, sent } = await twoHouseholdsOnePerson();
  await addItem(both, a.user.household, 'after they left');
  const mine = await api('/api/households/mine', { headers: inHousehold(a.user.household) }, a.token);
  const left = await api(
    '/api/households/leave',
    { method: 'POST', headers: inHousehold(a.user.household), body: { confirmName: mine.body.household.name } },
    a.token
  );
  assert.equal(left.status, 200, JSON.stringify(left.body));
  await flushPendingListActivity();
  assert.ok(!sent.some((m) => m.to === tokens.a), 'nothing reaches the one who left');
});
