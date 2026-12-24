const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer, stopTestServer, api, createUser } = require('./helpers');
const { outbox } = require('../src/utils/mailer');

before(startTestServer);
after(stopTestServer);

const as = (householdId) => ({ headers: { 'X-Household-Id': String(householdId) } });

// The log is written after the answer is sent, so a test has to give it a
// moment. Returns the names of whoever has a matching entry.
async function signInsIn(householdId, token, wanted, action = 'login') {
  for (let i = 0; i < 20; i += 1) {
    const { body } = await api('/api/audit-log', as(householdId), token);
    const names = body.logs.filter((l) => l.entityType === 'auth' && l.action === action).map((l) => l.userName);
    if (!wanted || names.includes(wanted)) return names;
    await new Promise((r) => setTimeout(r, 100));
  }
  return [];
}

// The leaver's FIRST household, with somebody else staying in it.
async function leftTheFirstOne(prefix) {
  const leaver = await createUser(`${prefix}Leaver`);
  const stays = await createUser(`${prefix}Stays`);
  const invite = await api('/api/households/invite', { method: 'POST' }, leaver.token);
  const joined = await api('/api/households/join', { method: 'POST', body: { code: invite.body.inviteCode } }, stays.token);
  const { id: left, name } = joined.body.household;
  const res = await api('/api/households/leave', { ...as(left), method: 'POST', body: { confirmName: name } }, leaver.token);
  assert.equal(res.status, 200);
  return { leaver, stays, left, now: res.body.household.id };
}

test('those who stayed do not see when somebody who left signs in', async () => {
  const { leaver, stays, left, now } = await leftTheFirstOne('SignIn');
  const login = await api('/api/auth/login', { method: 'POST', body: { email: leaver.email, password: 'password123' } });
  assert.equal(login.status, 200);

  assert.deepEqual(await signInsIn(now, login.body.token, leaver.user.name), [leaver.user.name]);
  assert.deepEqual(await signInsIn(left, stays.token), []);
});

test('nor when they set a new password by mail', async () => {
  const { leaver, stays, left, now } = await leftTheFirstOne('SignInReset');
  await api('/api/auth/forgot-password', { method: 'POST', body: { email: leaver.email } });
  const code = outbox.filter((m) => m.to === leaver.email).at(-1).text.match(/\b(\d{6})\b/)[1];
  const reset = await api('/api/auth/reset-password', {
    method: 'POST',
    body: { email: leaver.email, code, password: 'a-brand-new-pass' },
  });
  assert.equal(reset.status, 200);

  assert.deepEqual(await signInsIn(now, reset.body.token, leaver.user.name, 'update'), [leaver.user.name]);
  assert.deepEqual(await signInsIn(left, stays.token, null, 'update'), []);
});

test('somebody still in their first household is logged there, also after joining another', async () => {
  const owner = await createUser('SignInOwner');
  const both = await createUser('SignInBoth');
  const invite = await api('/api/households/invite', { method: 'POST' }, owner.token);
  await api('/api/households/join', { method: 'POST', body: { code: invite.body.inviteCode } }, both.token);

  await api('/api/auth/login', { method: 'POST', body: { email: both.email, password: 'password123' } });
  assert.deepEqual(await signInsIn(both.user.household, both.token, both.user.name), [both.user.name]);
});
