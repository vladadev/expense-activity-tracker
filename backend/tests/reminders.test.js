const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { startTestServer, stopTestServer, api, createUser } = require('./helpers');
const WishlistItem = require('../src/models/WishlistItem');
const { checkReminders } = require('../src/utils/reminders');

before(startTestServer);
after(stopTestServer);

// A reminder goes to everyone who belongs to the household it was set in.
// It used to look only at each account's first household, so a task in a
// second household (one made later, or joined) reached nobody.

async function dueTask(household, title, addedBy) {
  return WishlistItem.create({
    household,
    addedBy,
    category: new mongoose.Types.ObjectId(),
    scope: 'todo',
    title,
    reminderEnabled: true,
    reminderAt: new Date(Date.now() - 60 * 1000),
  });
}

describe('reminders', () => {
  test('a task in a second household reaches its member', async () => {
    const { token, user } = await createUser('SecondHome');
    const made = await api('/api/households', { method: 'POST', body: { name: 'Vikendica' } }, token);
    assert.equal(made.status, 201);
    const pushToken = `ExponentPushToken[second-${Date.now()}]`;
    assert.equal((await api('/api/push-token', { method: 'POST', body: { expoPushToken: pushToken } }, token)).status, 200);
    const task = await dueTask(made.body.household.id, 'Zaliti cvece', user.id);

    const sent = [];
    await checkReminders({ send: async (to, title) => sent.push({ to, title }) });

    assert.ok(
      sent.some((s) => s.to === pushToken && s.title.includes('Zaliti cvece')),
      'the reminder went to the member of the second household'
    );
    assert.equal((await WishlistItem.findById(task._id)).reminderSent, true);
  });

  test('a member who left does not get the household reminders', async () => {
    const owner = await createUser('StaysHome');
    const leaver = await createUser('LeftHome');
    const invite = await api('/api/households/invite', { method: 'POST' }, owner.token);
    assert.equal(invite.status, 200);
    const code = invite.body.inviteCode || invite.body.code;
    assert.equal((await api('/api/households/join', { method: 'POST', body: { code } }, leaver.token)).status, 200);
    const households = (await api('/api/households', {}, leaver.token)).body.households;
    const shared = households.find((h) => h.memberCount === 2) || households[households.length - 1];
    const leaverToken = `ExponentPushToken[left-${Date.now()}]`;
    await api('/api/push-token', { method: 'POST', body: { expoPushToken: leaverToken } }, leaver.token);
    const left = await api('/api/households/leave', { method: 'POST', headers: { 'X-Household-Id': String(shared.id) }, body: { confirmName: shared.name } }, leaver.token);
    assert.equal(left.status, 200, JSON.stringify(left.body));
    await dueTask(shared.id, 'Samo za ostale', owner.user.id);

    const sent = [];
    await checkReminders({ send: async (to, title) => sent.push({ to, title }) });

    assert.ok(!sent.some((s) => s.to === leaverToken), 'someone who left gets nothing from that household');
  });

  test('a reminder push says which task it is, so a tap can open it', async () => {
    const { token, user } = await createUser('ReminderTap');
    const households = (await api('/api/households', {}, token)).body.households;
    const pushToken = `ExponentPushToken[tap-${Date.now()}]`;
    await api('/api/push-token', { method: 'POST', body: { expoPushToken: pushToken } }, token);
    const task = await dueTask(households[0].id, 'Iznesi smece', user.id);

    const sent = [];
    await checkReminders({ send: async (to, title, body, data) => sent.push({ to, data }) });

    const mine = sent.find((s) => s.to === pushToken);
    assert.ok(mine, 'the reminder went out');
    assert.deepEqual(mine.data, {
      entityType: 'wishlistItem',
      entityId: String(task._id),
      household: String(households[0].id),
      action: 'reminder',
    });
  });
});
