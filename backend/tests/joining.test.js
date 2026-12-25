const { test, before, after, afterEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { startTestServer, stopTestServer, api, createUser, bring } = require('./helpers');
const { setPushTransport } = require('../src/utils/actionPush');
const { MAX_MEMBERS } = require('../src/utils/household');
const Household = require('../src/models/Household');
const JoinRequest = require('../src/models/JoinRequest');
const Membership = require('../src/models/Membership');

before(startTestServer);
after(stopTestServer);
afterEach(() => setPushTransport(null));

const as = (household) => ({ headers: { 'X-Household-Id': String(household) } });
const invite = (user, household = user.user.household) =>
  api('/api/households/invite', { ...as(household), method: 'POST', body: { format: 2 } }, user.token);
const join = (user, code) => api('/api/households/join', { method: 'POST', body: { code, format: 2 } }, user.token);
const decide = (user, id, what, household = user.user.household) =>
  api(`/api/households/requests/${id}/${what}`, { ...as(household), method: 'POST' }, user.token);
const mine = async (user, household = user.user.household) =>
  (await api('/api/households/mine', as(household), user.token)).body.household;
const listOf = async (user) => (await api('/api/households', {}, user.token)).body;

async function until(check, ms = 3000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (check()) return true;
    await new Promise((r) => setTimeout(r, 25));
  }
  return check();
}

async function registerPhone(user, name) {
  const token = `ExponentPushToken[${name}-${Date.now()}]`;
  const res = await api('/api/push-token', { method: 'POST', body: { expoPushToken: token } }, user.token);
  assert.equal(res.status, 200);
  return token;
}

describe('the code', () => {
  test('is ten characters, lasts a day, and is not kept in readable form', async () => {
    const host = await createUser('CodeHost');
    const { status, body } = await invite(host);
    assert.equal(status, 200);
    assert.match(body.inviteCode, /^[A-HJ-NP-Z2-9]{10}$/);
    const hours = (new Date(body.expiresAt) - Date.now()) / 3600000;
    assert.ok(hours > 23.9 && hours <= 24, `lasts ${hours} h`);

    const stored = await Household.findById(host.user.household).lean();
    assert.ok(!JSON.stringify(stored).includes(body.inviteCode), 'the code itself is not in the database');
    const seen = await mine(host);
    assert.ok(!JSON.stringify(seen).includes(body.inviteCode), 'so it cannot be read back');
    assert.equal(new Date(seen.invite.expiresAt).getTime(), new Date(body.expiresAt).getTime(), 'only that there is one');
  });

  test('may be typed in small letters, with a space or a dash in the middle', async () => {
    const host = await createUser('TypeHost');
    const guest = await createUser('TypeGuest');
    const code = (await invite(host)).body.inviteCode;
    const typed = `${code.slice(0, 5)} - ${code.slice(5)}`.toLowerCase();
    assert.equal((await join(guest, typed)).status, 202);
  });

  test('a new one cancels the one before it', async () => {
    const host = await createUser('AgainHost');
    const guest = await createUser('AgainGuest');
    const first = (await invite(host)).body.inviteCode;
    await invite(host);
    assert.equal((await join(guest, first)).status, 404);
  });

  test('can be cancelled', async () => {
    const host = await createUser('CancelHost');
    const guest = await createUser('CancelGuest');
    const { inviteCode } = (await invite(host)).body;
    assert.equal((await api('/api/households/invite', { ...as(host.user.household), method: 'DELETE' }, host.token)).status, 200);
    assert.equal((await mine(host)).invite, null);
    assert.equal((await join(guest, inviteCode)).status, 404);
  });

  test('an expired one is refused', async () => {
    const host = await createUser('OldHost');
    const guest = await createUser('OldGuest');
    const { inviteCode } = (await invite(host)).body;
    await Household.updateOne({ _id: host.user.household }, { inviteCodeExpiresAt: new Date(Date.now() - 1000) });
    assert.equal((await join(guest, inviteCode)).status, 404);
  });

  test('something that is not text is refused, not looked up', async () => {
    const guest = await createUser('OddGuest');
    for (const code of [{ $ne: null }, ['a'], 5, null, '', '   ']) {
      const res = await join(guest, code);
      assert.equal(res.status, 400, JSON.stringify(code));
    }
  });

  // Reading the household, deciding, and clearing the code afterwards let
  // everybody who arrived together in on one code.
  test('several people using the same one at once: one of them gets to ask', async () => {
    const host = await createUser('RaceHost');
    const guests = await Promise.all([1, 2, 3, 4, 5].map((n) => createUser(`RaceGuest${n}`)));
    const { inviteCode } = (await invite(host)).body;
    const answers = await Promise.all(guests.map((g) => join(g, inviteCode)));
    assert.deepEqual(answers.map((a) => a.status).sort(), [202, 404, 404, 404, 404]);
    assert.equal((await mine(host)).requests.length, 1);
  });
});

describe('waiting to be let in', () => {
  test('somebody with a good code sees nothing until a member approves', async () => {
    const host = await createUser('WaitHost');
    const guest = await createUser('WaitGuest');
    const home = host.user.household;
    const asked = await join(guest, (await invite(host)).body.inviteCode);
    assert.equal(asked.status, 202);
    assert.deepEqual(Object.keys(asked.body), ['request']);
    assert.ok(!JSON.stringify(asked.body).includes('household'), 'not even whose household it is');

    for (const path of ['/api/expenses', '/api/households/mine', '/api/audit-log', '/api/notifications', '/api/categories?scope=expense']) {
      assert.equal((await api(path, as(home), guest.token)).status, 403, path);
    }
    const own = await listOf(guest);
    assert.equal(own.households.length, 1, 'only their own');
    assert.deepEqual(own.requests.map((r) => r.status), ['waiting']);

    const seen = await mine(host);
    assert.deepEqual(
      seen.requests.map((r) => ({ id: r.id, name: r.name, email: r.email })),
      [{ id: asked.body.request.id, name: guest.user.name, email: guest.email }]
    );
    assert.equal(seen.members.length, 1);

    const ok = await decide(host, asked.body.request.id, 'approve');
    assert.equal(ok.status, 200);
    assert.equal((await api('/api/expenses', as(home), guest.token)).status, 200, 'in at once');
    assert.equal((await mine(host)).requests.length, 0);
    const after = await listOf(guest);
    assert.equal(after.households.length, 2);
    assert.equal(after.requests.length, 0);
  });

  test('a declined one stays out, and is told', async () => {
    const host = await createUser('NoHost');
    const guest = await createUser('NoGuest');
    const { request } = (await join(guest, (await invite(host)).body.inviteCode)).body;
    assert.equal((await decide(host, request.id, 'decline')).status, 200);
    assert.equal((await api('/api/expenses', as(host.user.household), guest.token)).status, 403);
    assert.equal((await mine(host)).requests.length, 0);
    assert.deepEqual((await listOf(guest)).requests.map((r) => r.status), ['declined']);
    assert.equal((await decide(host, request.id, 'approve')).status, 404, 'and cannot be approved afterwards');

    assert.equal((await api(`/api/households/requests/${request.id}`, { method: 'DELETE' }, guest.token)).status, 200);
    assert.equal((await listOf(guest)).requests.length, 0, 'the note can be put away');
  });

  test('whoever asked can take it back, and nobody else can', async () => {
    const host = await createUser('BackHost');
    const guest = await createUser('BackGuest');
    const stranger = await createUser('BackStranger');
    const { request } = (await join(guest, (await invite(host)).body.inviteCode)).body;
    assert.equal((await api(`/api/households/requests/${request.id}`, { method: 'DELETE' }, stranger.token)).status, 404);
    assert.equal((await mine(host)).requests.length, 1);
    assert.equal((await api(`/api/households/requests/${request.id}`, { method: 'DELETE' }, guest.token)).status, 200);
    assert.equal((await decide(host, request.id, 'approve')).status, 404);
  });

  test('neither the person asking nor another household can approve', async () => {
    const host = await createUser('WhoHost');
    const guest = await createUser('WhoGuest');
    const other = await createUser('WhoOther');
    const { request } = (await join(guest, (await invite(host)).body.inviteCode)).body;
    assert.equal((await decide(guest, request.id, 'approve', host.user.household)).status, 403);
    assert.equal((await decide(guest, request.id, 'approve')).status, 404);
    assert.equal((await decide(other, request.id, 'approve')).status, 404);
    assert.equal((await decide(other, request.id, 'decline')).status, 404);
    assert.equal((await decide(host, 'nonsense', 'approve')).status, 404);
    assert.equal((await mine(host)).requests.length, 1);
  });

  test('any member can approve, not only whoever made the household', async () => {
    const host = await createUser('AnyHost');
    const second = await createUser('AnySecond');
    const third = await createUser('AnyThird');
    const home = host.user.household;
    await bring(host.token, second.token, home);
    const { request } = (await join(third, (await invite(second, home)).body.inviteCode)).body;
    assert.equal((await decide(second, request.id, 'approve', home)).status, 200);
    assert.equal((await mine(host)).members.length, 3);
  });

  test('a member with a code is told they are in, and the code is not used up', async () => {
    const host = await createUser('InHost');
    const guest = await createUser('InGuest');
    const { inviteCode } = (await invite(host)).body;
    assert.equal((await join(host, inviteCode)).status, 409);
    assert.equal((await join(guest, inviteCode)).status, 202);
    const next = (await invite(host)).body.inviteCode;
    assert.equal((await join(guest, next)).status, 409, 'already waiting');
    assert.equal((await mine(host)).requests.length, 1);
  });

  test('a request nobody answered is gone after a week', async () => {
    const host = await createUser('WeekHost');
    const guest = await createUser('WeekGuest');
    const { request } = (await join(guest, (await invite(host)).body.inviteCode)).body;
    await JoinRequest.updateOne({ _id: request.id }, { expiresAt: new Date(Date.now() - 1000) });
    assert.equal((await mine(host)).requests.length, 0);
    assert.equal((await listOf(guest)).requests.length, 0);
    assert.equal((await decide(host, request.id, 'approve')).status, 404);
  });

  test('the members are told who asks, and the one who asked is told of the yes', async () => {
    const host = await createUser('TellHost');
    const second = await createUser('TellSecond');
    const guest = await createUser('TellGuest');
    const home = host.user.household;
    await bring(host.token, second.token, home);
    const phones = {
      host: await registerPhone(host, 'host'),
      second: await registerPhone(second, 'second'),
      guest: await registerPhone(guest, 'guest'),
    };
    const sent = [];
    setPushTransport(async (m) => sent.push(m));

    const { request } = (await join(guest, (await invite(host)).body.inviteCode)).body;
    assert.ok(await until(() => sent.length >= 2), 'both members');
    assert.deepEqual(sent.map((m) => m.to).sort(), [phones.host, phones.second].sort());
    for (const m of sent) {
      assert.ok(m.title.includes(guest.user.name) && m.body.includes(guest.email), JSON.stringify(m));
      assert.equal(m.data.household, String(home));
    }

    sent.length = 0;
    await decide(host, request.id, 'approve');
    assert.ok(await until(() => sent.length >= 2));
    assert.deepEqual(sent.map((m) => m.to).sort(), [phones.guest, phones.second].sort(), 'not the one who approved');
  });
});

describe('six members at most', () => {
  test('also when more are approved at the same moment', async () => {
    const host = await createUser('SixHost');
    const home = host.user.household;
    const guests = await Promise.all([1, 2, 3, 4, 5, 6, 7].map((n) => createUser(`SixGuest${n}`)));
    const ids = [];
    for (const g of guests) ids.push((await join(g, (await invite(host)).body.inviteCode)).body.request.id);

    const answers = await Promise.all(ids.map((id) => decide(host, id, 'approve')));
    assert.equal(answers.filter((a) => a.status === 200).length, MAX_MEMBERS - 1);
    assert.equal(answers.filter((a) => a.status === 409).length, 2);
    assert.equal(await Membership.countDocuments({ household: home, status: 'active' }), MAX_MEMBERS);
    assert.equal((await mine(host)).requests.length, 2, 'the others still wait');
    assert.equal((await invite(host)).status, 409);
  });
});

// 1.3.0 before its update of 25 December 2026 made codes of six characters and
// has no screen to approve with. A phone that has not updated is told so, in
// words, because it shows the words of a refusal and knows none of the codes.
describe('an app from before the approval', () => {
  const oldInvite = (user) => api('/api/households/invite', { ...as(user.user.household), method: 'POST' }, user.token);
  const oldJoin = (user, code) => api('/api/households/join', { method: 'POST', body: { code } }, user.token);

  test('is told to update when it wants a code, and gets none', async () => {
    const host = await createUser('PastHost');
    const { inviteCode, expiresAt } = (await invite(host)).body;
    assert.ok(inviteCode);
    const refused = await oldInvite(host);
    assert.equal(refused.status, 409);
    assert.equal(refused.body.code, 'UPDATE_APP');
    assert.match(refused.body.error, /update/i);
    assert.equal(refused.body.inviteCode, undefined);
    assert.equal((await mine(host)).invite.expiresAt, expiresAt, 'the code that is out stays good');
  });

  test('is told to update when it enters one, which is not used up by it', async () => {
    const host = await createUser('PastOwner');
    const guest = await createUser('PastGuest');
    const { inviteCode } = (await invite(host)).body;
    const refused = await oldJoin(guest, inviteCode);
    assert.equal(refused.status, 409);
    assert.equal(refused.body.code, 'UPDATE_APP');
    assert.deepEqual((await mine(host)).requests, []);
    assert.equal((await join(guest, inviteCode)).status, 202);
  });

  test('a code of six characters left from before opens nothing and is not shown', async () => {
    const host = await createUser('LeftHost');
    const guest = await createUser('LeftGuest');
    const short = Date.now().toString(36).slice(-6).toUpperCase();
    await Household.collection.updateOne(
      { _id: new mongoose.Types.ObjectId(String(host.user.household)) },
      { $set: { inviteCode: short, inviteCodeExpiresAt: new Date(Date.now() + 3600000) } }
    );
    assert.equal((await join(guest, short)).status, 404);
    const seen = await mine(host);
    assert.equal(seen.invite, null);
    assert.ok(!JSON.stringify(seen).includes(short));
  });
});

describe('a refusal', () => {
  test('carries a code, so that the app can say it in the language it is in', async () => {
    const host = await createUser('RefuseHost');
    const guest = await createUser('RefuseGuest');

    const wrong = await join(guest, 'AAAAABBBBB');
    assert.deepEqual([wrong.status, wrong.body.code], [404, 'WRONG_CODE']);

    const own = await join(host, (await invite(host)).body.inviteCode);
    assert.deepEqual([own.status, own.body.code], [409, 'ALREADY_IN']);

    // The last place goes while they wait at the door.
    const asked = await join(guest, (await invite(host)).body.inviteCode);
    assert.equal(asked.status, 202);
    const others = await Promise.all(Array.from({ length: MAX_MEMBERS - 1 }, (_, i) => createUser(`Filler${i}`)));
    await Membership.insertMany(others.map((o) => ({ user: o.user.id, household: host.user.household })));
    const full = await decide(host, asked.body.request.id, 'approve');
    assert.deepEqual([full.status, full.body.code], [409, 'FULL']);
    const noMore = await invite(host);
    assert.deepEqual([noMore.status, noMore.body.code], [409, 'FULL']);

    const gone = await decide(host, String(new (require('mongoose').Types.ObjectId)()), 'approve');
    assert.deepEqual([gone.status, gone.body.code], [404, 'NOT_WAITING']);
  });
});

describe('the request in the bell', () => {
  const asks = async (user, household) =>
    (await api('/api/notifications?members=1', as(household), user.token)).body.notifications.filter((n) => n.details?.change === 'asked');

  test('says whether it still waits, also to the member who answered it', async () => {
    const host = await createUser('BellHost');
    const guest = await createUser('BellGuest');
    const home = host.user.household;
    const ask = async () => (await join(guest, (await invite(host)).body.inviteCode)).body.request.id;

    const first = await ask();
    assert.deepEqual((await asks(host, home)).map((n) => n.waiting), [true]);
    await decide(host, first, 'decline');
    assert.deepEqual((await asks(host, home)).map((n) => n.waiting), [false]);

    // Asked again: only the new one waits. Taken back: neither.
    const second = await ask();
    assert.deepEqual((await asks(host, home)).map((n) => n.waiting), [true, false]);
    assert.equal((await api(`/api/households/requests/${second}`, { method: 'DELETE' }, guest.token)).status, 200);
    assert.deepEqual((await asks(host, home)).map((n) => n.waiting), [false, false]);

    await decide(host, await ask(), 'approve');
    assert.deepEqual((await asks(host, home)).map((n) => n.waiting), [false, false, false]);
  });
});
