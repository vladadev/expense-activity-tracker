const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer, stopTestServer, api, createUser } = require('./helpers');
const Membership = require('../src/models/Membership');

before(startTestServer);
after(stopTestServer);

const as = (householdId) => ({ headers: { 'X-Household-Id': String(householdId) } });
const invite = (token, household) => api('/api/households/invite', { ...as(household), method: 'POST' }, token);
const join = (token, code) => api('/api/households/join', { method: 'POST', body: { code } }, token);
const leave = (token, household, confirmName) =>
  api('/api/households/leave', { ...as(household), method: 'POST', body: { confirmName } }, token);

async function pair(prefix) {
  const owner = await createUser(`${prefix}Owner`);
  const other = await createUser(`${prefix}Other`);
  const home = owner.user.household;
  const joined = await join(other.token, (await invite(owner.token, home)).body.inviteCode);
  assert.equal(joined.status, 200);
  return { owner, other, home, name: joined.body.household.name };
}

test('a code that was out when somebody left does not let them back in', async () => {
  const { owner, other, home, name } = await pair('Code');
  const { inviteCode } = (await invite(owner.token, home)).body;
  assert.equal((await leave(other.token, home, name)).status, 200);

  assert.equal((await join(other.token, inviteCode)).status, 404);
  const mine = await api('/api/households/mine', as(home), owner.token);
  assert.equal(mine.body.household.inviteCode, null, 'and the app no longer shows it');
  assert.equal(mine.body.household.members.length, 1);
});

test('somebody who left can be invited back with a new code', async () => {
  const { owner, other, home, name } = await pair('Back');
  await leave(other.token, home, name);
  const fresh = await invite(owner.token, home);
  assert.equal((await join(other.token, fresh.body.inviteCode)).status, 200);
});

test('an attempt to leave that is refused leaves the code alone', async () => {
  const { owner, other, home } = await pair('Refused');
  const { inviteCode } = (await invite(owner.token, home)).body;
  assert.equal((await leave(other.token, home, 'not the name')).status, 400);
  const mine = await api('/api/households/mine', as(home), owner.token);
  assert.equal(mine.body.household.inviteCode, inviteCode);
});

// Leaving the only household makes a new one straight after. If that second
// step fails, the account has nowhere to be, and must not land in the old one.
test('an account that left and has nowhere else is in no household, not in its first', async () => {
  const { owner, other, home } = await pair('Nowhere');
  // The first household is the one the owner made; the other stays in it.
  await Membership.updateOne({ user: owner.user.id, household: home }, { status: 'left', leftAt: new Date() });

  const res = await api('/api/expenses', {}, owner.token);
  assert.equal(res.status, 409);
  assert.equal(res.body.code, 'NO_HOUSEHOLD');
  assert.equal((await api('/api/expenses', as(home), other.token)).status, 200, 'the one who stayed is not affected');
});

test('an account from before memberships existed still reaches its household', async () => {
  const old = await createUser('BeforeMemberships');
  await Membership.deleteMany({ user: old.user.id });
  const res = await api('/api/households/mine', {}, old.token);
  assert.equal(res.status, 200);
  assert.equal(String(res.body.household.id), String(old.user.household));
});
