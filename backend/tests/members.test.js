const { test, before, after, afterEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer, stopTestServer, api, createUser, bring } = require('./helpers');
const { setPushTransport } = require('../src/utils/actionPush');
const Household = require('../src/models/Household');
const Membership = require('../src/models/Membership');

before(startTestServer);
after(stopTestServer);
afterEach(() => setPushTransport(null));

const as = (household) => ({ headers: { 'X-Household-Id': String(household) } });
const post = (user, household, path, body) =>
  api(`/api/households/${path}`, { ...as(household), method: 'POST', body }, user.token);
const mine = async (user, household) => (await api('/api/households/mine', as(household), user.token)).body.household;
const remove = (user, household, who, confirmName) => post(user, household, `members/${who}/remove`, { confirmName });
const idOf = (user) => String(user.user.id);

// `count` people in the first one's household, in the order they came.
async function household(prefix, count = 3) {
  const people = [];
  for (let i = 0; i < count; i++) people.push(await createUser(`${prefix}${i}`));
  const home = people[0].user.household;
  for (const p of people.slice(1)) await bring(people[0].token, p.token, home);
  const { name } = await mine(people[0], home);
  return { people, home, name };
}

describe('the owner', () => {
  test('is whoever made the household, and stays that when others come', async () => {
    const { people, home } = await household('Own', 2);
    assert.equal(String((await mine(people[1], home)).owner), idOf(people[0]));
    const second = await api('/api/households', { method: 'POST', body: { name: 'Vikendica' } }, people[1].token);
    assert.equal(String((await mine(people[1], second.body.household.id)).owner), idOf(people[1]));
  });

  // Households from before there was an owner have none written down.
  test('in an older household is the member who has been there longest', async () => {
    const { people, home, name } = await household('Older', 2);
    await Household.collection.updateOne({ _id: (await Household.findById(home))._id }, { $unset: { owner: 1 } });
    assert.equal(String((await mine(people[1], home)).owner), idOf(people[0]));
    assert.equal((await remove(people[1], home, idOf(people[0]), name)).status, 403);
    assert.equal((await remove(people[0], home, idOf(people[1]), name)).status, 200);
  });

  test('can hand it over, to a member only, and only the owner can', async () => {
    const { people, home, name } = await household('Hand', 3);
    const stranger = await createUser('HandStranger');
    assert.equal((await post(people[1], home, 'owner', { user: idOf(people[1]) })).status, 403);
    for (const user of [idOf(stranger), 'nonsense', undefined, { $ne: null }]) {
      assert.equal((await post(people[0], home, 'owner', { user })).status, 400, JSON.stringify(user));
    }
    assert.equal((await post(people[0], home, 'owner', { user: idOf(people[1]) })).status, 200);
    assert.equal(String((await mine(people[0], home)).owner), idOf(people[1]));
    assert.equal((await remove(people[0], home, idOf(people[2]), name)).status, 403, 'no longer theirs to do');
  });

  test('leaving hands it to whoever has been there longest', async () => {
    const { people, home, name } = await household('Goes', 3);
    assert.equal((await post(people[0], home, 'leave', { confirmName: name })).status, 200);
    assert.equal(String((await mine(people[2], home)).owner), idOf(people[1]));

    await bring(people[1].token, people[0].token, home);
    assert.equal(String((await mine(people[2], home)).owner), idOf(people[1]), 'coming back does not take it back');
  });
});

describe('removing a member', () => {
  test('ends access at once and keeps what they entered', async () => {
    const { people, home, name } = await household('Out', 2);
    const [owner, other] = people;
    const made = await api(
      '/api/expenses',
      { ...as(home), method: 'POST', body: { amount: 12, category: 'Ostalo', type: 'personal', date: '2026-12-01', description: 'theirs' } },
      other.token
    );
    assert.equal(made.status, 201, JSON.stringify(made.body));
    assert.equal((await api('/api/expenses', as(home), other.token)).status, 200);

    assert.equal((await remove(owner, home, idOf(other), name)).status, 200);

    const refused = await api('/api/expenses', as(home), other.token);
    assert.equal(refused.status, 403);
    assert.equal(refused.body.code, 'NOT_A_MEMBER');
    const kept = await api('/api/expenses', as(home), owner.token);
    assert.ok(kept.body.expenses.some((e) => e.description === 'theirs'));
    assert.equal((await mine(owner, home)).members.length, 1);
    const own = await api('/api/households', {}, other.token);
    assert.deepEqual(own.body.households.map((h) => String(h.id)), [String(other.user.household)], 'their own is untouched');
  });

  test('is the owner alone to do, and never to the owner', async () => {
    const { people, home, name } = await household('May', 3);
    const stranger = await createUser('MayStranger');
    assert.equal((await remove(people[1], home, idOf(people[2]), name)).status, 403);
    assert.equal((await remove(people[1], home, idOf(people[0]), name)).status, 403);
    assert.equal((await remove(people[0], home, idOf(people[0]), name)).status, 409, 'the owner leaves instead');
    assert.equal((await remove(stranger, home, idOf(people[1]), name)).status, 403);
    assert.equal((await remove(people[0], home, idOf(stranger), name)).status, 404);
    assert.equal((await remove(people[0], home, 'nonsense', name)).status, 404);
    assert.equal((await mine(people[0], home)).members.length, 3);
  });

  test('needs the name of the household typed out', async () => {
    const { people, home } = await household('Type', 2);
    for (const typed of ['not it', undefined, { $ne: null }]) {
      assert.equal((await remove(people[0], home, idOf(people[1]), typed)).status, 400);
    }
    assert.equal((await mine(people[0], home)).members.length, 2);
  });

  test('cancels the code that is out: they may know it', async () => {
    const { people, home, name } = await household('Know', 2);
    const { inviteCode } = (await post(people[0], home, 'invite', { format: 2 })).body;
    await remove(people[0], home, idOf(people[1]), name);
    const back = await api('/api/households/join', { method: 'POST', body: { code: inviteCode, format: 2 } }, people[1].token);
    assert.equal(back.status, 404);
  });

  test('somebody with nowhere else gets a household of their own', async () => {
    const { people, home, name } = await household('Else', 2);
    const other = people[1];
    await Membership.updateOne({ user: other.user.id, household: other.user.household }, { status: 'left', leftAt: new Date() });
    await remove(people[0], home, idOf(other), name);
    const { households } = (await api('/api/households', {}, other.token)).body;
    assert.equal(households.length, 1);
    assert.equal(households[0].memberCount, 1);
  });

  test('is told to them and to the others, and written down', async () => {
    const { people, home, name } = await household('Told', 3);
    const phone = {};
    for (const [i, p] of people.entries()) {
      phone[i] = `ExponentPushToken[told${i}-${Date.now()}]`;
      await api('/api/push-token', { method: 'POST', body: { expoPushToken: phone[i] } }, p.token);
    }
    const sent = [];
    setPushTransport(async (m) => sent.push(m));
    await remove(people[0], home, idOf(people[1]), name);
    const end = Date.now() + 3000;
    while (sent.length < 2 && Date.now() < end) await new Promise((r) => setTimeout(r, 25));
    assert.deepEqual(sent.map((m) => m.to).sort(), [phone[1], phone[2]].sort());

    const log = await api('/api/audit-log?members=1', as(home), people[2].token);
    assert.ok(log.body.logs.some((l) => l.entityType === 'member' && l.details.change === 'removed' && l.details.name === people[1].user.name));
    const bell = await api('/api/notifications?members=1', as(home), people[2].token);
    assert.ok(bell.body.notifications.some((n) => n.details?.change === 'removed'));
    const unread = await api('/api/notifications/unread-count?members=1', as(home), people[2].token);
    assert.ok(unread.body.count >= 1);

    // 1.3.0 has no words for these, so it is not sent them.
    for (const path of ['/api/audit-log', '/api/notifications']) {
      const { body } = await api(path, as(home), people[2].token);
      assert.ok(!(body.logs || body.notifications).some((l) => l.entityType === 'member'), path);
    }
    assert.equal((await api('/api/notifications/unread-count', as(home), people[2].token)).body.count, 0);
  });
});

describe('leaving', () => {
  // Each counted the other as still there, and the household was left with
  // nobody in it and records nobody can reach.
  test('the last two at the same moment: one of them stays', async () => {
    const { people, home, name } = await household('Both', 2);
    const answers = await Promise.all(people.map((p) => post(p, home, 'leave', { confirmName: name })));
    assert.deepEqual(answers.map((a) => a.status).sort(), [200, 409]);
    assert.equal(await Membership.countDocuments({ household: home, status: 'active' }), 1);
  });

  test('is told to those who stay', async () => {
    const { people, home, name } = await household('Bye', 2);
    await post(people[1], home, 'leave', { confirmName: name });
    const { logs } = (await api('/api/audit-log?members=1', as(home), people[0].token)).body;
    assert.ok(logs.some((l) => l.entityType === 'member' && l.details.change === 'left' && l.userName === people[1].user.name));
  });
});
