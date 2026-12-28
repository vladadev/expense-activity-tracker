const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer, stopTestServer } = require('./helpers');
const { setPushTransport } = require('../src/utils/actionPush');
const { idFor } = require('../src/utils/mailedCodes');
const MailedCode = require('../src/models/MailedCode');
const Session = require('../src/models/Session');
const TwoStep = require('../src/models/TwoStep');
const { NEW_PASSWORD, post, state, login, mailsTo, lastMail, mailedCode, shows, withTwoSteps } = require('./twoStepHelpers');

const DAY = 24 * 60 * 60 * 1000;

before(startTestServer);
after(async () => {
  setPushTransport(null);
  await stopTestServer();
});

describe('neither the phone nor the codes', () => {
  // Asks for it to be turned off, the whole way.
  async function ask(person, from = login) {
    const { ticket } = (await from(person.email)).body;
    assert.equal((await post('second-step/lost', { ticket })).status, 200);
    const code = mailedCode(person.email);
    return post('second-step/lost/confirm', { ticket, code });
  }

  test('takes the mailed code, and happens in three days, not now', async () => {
    const person = await withTwoSteps('Lost');
    const pushed = [];
    await Session.updateOne({ user: person.id }, { expoPushToken: `ExponentPushToken[${person.id}]` });
    setPushTransport(async (m) => pushed.push(m));

    const { ticket } = (await login(person.email)).body;
    assert.equal((await post('second-step/lost', { ticket: 'nonsense' })).body.code, 'START_AGAIN');
    assert.equal((await post('second-step/lost', { ticket })).status, 200);
    const code = mailedCode(person.email);
    const wrong = code === '000000' ? '111111' : '000000';
    assert.equal((await post('second-step/lost/confirm', { ticket, code: wrong })).status, 400);
    assert.equal((await state(person.token)).body.offAt, null);

    const res = await post('second-step/lost/confirm', { ticket, code });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const wait = new Date(res.body.offAt) - Date.now();
    assert.ok(wait > 3 * DAY - 60000 && wait <= 3 * DAY, `${wait}`);

    assert.equal((await login(person.email)).body.next, 'code', 'still asked for until then');
    assert.equal((await state(person.token)).body.offAt, res.body.offAt);
    assert.match(lastMail(person.email).text, /3 dana/);
    assert.equal(pushed.length, 1);
    assert.equal(pushed[0].data.entityType, 'twoStep');
  });

  test('asking again does not move the day', async () => {
    const person = await withTwoSteps('LostTwice');
    const first = (await ask(person)).body.offAt;
    await TwoStep.updateOne({ _id: person.id }, { offAt: new Date(new Date(first) - DAY) });
    const second = (await ask(person, async (email) => {
      // As if a minute had gone by, so that another code is mailed.
      await MailedCode.deleteOne({ _id: idFor('lost', email) });
      return login(email);
    })).body.offAt;
    assert.equal(new Date(second).getTime(), new Date(first) - DAY);
  });

  test('after three days the password is enough, and a mail says it is off', async () => {
    const person = await withTwoSteps('LostOver');
    await ask(person);
    await TwoStep.updateOne({ _id: person.id }, { offAt: new Date(Date.now() - 1000) });
    const res = await login(person.email);
    assert.ok(res.body.token, JSON.stringify(res.body));
    assert.ok(mailsTo(person.email).some((m) => /isključena/i.test(m.subject)));
    assert.deepEqual((await state(person.token)).body, { offered: true, on: false });
  });

  test('a signed-in phone can keep it on', async () => {
    const person = await withTwoSteps('Keep');
    await ask(person);
    assert.equal((await post('two-step/keep', {})).status, 401);
    assert.equal((await post('two-step/keep', {}, person.token)).status, 200);
    const now = (await state(person.token)).body;
    assert.equal(now.on, true);
    assert.equal(now.offAt, null);
  });

  test('finding the phone after all, and signing in with it, keeps it on', async () => {
    const person = await withTwoSteps('Found');
    await ask(person);
    const { ticket } = (await login(person.email)).body;
    assert.equal((await post('second-step', { ticket, code: shows(person.secret) })).status, 200);
    assert.equal((await state(person.token)).body.offAt, null);
  });

  test('works from a forgotten password too', async () => {
    const person = await withTwoSteps('LostAll');
    const res = await ask(person, async (email) => {
      await post('forgot-password', { email });
      return post('reset-password', { format: 2, steps: 2, email, code: mailedCode(email), password: NEW_PASSWORD });
    });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.ok((await login(person.email)).body.next, 'the password has not changed');
  });
});
