const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer, stopTestServer, api, createUser } = require('./helpers');

before(startTestServer);
after(stopTestServer);

const save = (user, owner, household) =>
  api(
    '/api/savings',
    { method: 'POST', headers: { 'X-Household-Id': household }, body: { type: 'personal', direction: 'deposit', amount: 10, owner } },
    user.token
  );
const edit = (user, id, body, household) =>
  api(`/api/savings/${id}`, { method: 'PUT', headers: { 'X-Household-Id': household }, body }, user.token);

test('savings can only be put on somebody who is in the household', async () => {
  const host = await createUser('SaveHost');
  const partner = await createUser('SavePartner');
  const stranger = await createUser('SaveStranger');
  const home = host.user.household;
  const invite = await api('/api/households/invite', { method: 'POST' }, host.token);
  await api('/api/households/join', { method: 'POST', body: { code: invite.body.inviteCode } }, partner.token);

  const theirs = await save(host, partner.user.id, home);
  assert.equal(theirs.status, 201);
  assert.equal(String(theirs.body.entry.owner), partner.user.id);
  const mine = await save(host, undefined, home);
  assert.equal(String(mine.body.entry.owner), host.user.id);

  for (const owner of [stranger.user.id, '6b2cd411e7f5ddca4aab199c', 'not-an-id', { $ne: null }, [partner.user.id]]) {
    assert.equal((await save(host, owner, home)).status, 400, `new: ${JSON.stringify(owner)}`);
    assert.equal((await edit(host, mine.body.entry._id, { owner }, home)).status, 400, `edit: ${JSON.stringify(owner)}`);
  }
  assert.equal((await edit(host, mine.body.entry._id, { owner: partner.user.id }, home)).status, 200);

  // Leaving keeps the records. The app sends the owner back with every edit,
  // so an old entry of someone who left must still be editable.
  const { body } = await api('/api/households/mine', { headers: { 'X-Household-Id': home } }, partner.token);
  const left = await api(
    '/api/households/leave',
    { method: 'POST', headers: { 'X-Household-Id': home }, body: { confirmName: body.household.name } },
    partner.token
  );
  assert.equal(left.status, 200);
  assert.equal((await save(host, partner.user.id, home)).status, 400, 'nothing new for somebody who left');
  const kept = await edit(host, theirs.body.entry._id, { owner: partner.user.id, amount: 12 }, home);
  assert.equal(kept.status, 200, 'but their old entry can still be corrected');
  assert.equal(kept.body.entry.amount, 12);
});
