const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer, stopTestServer, api, createUser } = require('./helpers');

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
