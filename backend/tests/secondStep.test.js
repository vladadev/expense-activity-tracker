const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer, stopTestServer, api, createUser } = require('./helpers');
const { verifyToken } = require('../src/utils/jwt');
const Session = require('../src/models/Session');
const User = require('../src/models/User');
const { NEW_PASSWORD, post, state, login, mailsTo, lastMail, mailedCode, shows, wrongFor, withTwoSteps } = require('./twoStepHelpers');

before(startTestServer);
after(stopTestServer);

describe('signing in with two steps', () => {
  test('an account without it signs in as before', async () => {
    const { email } = await createUser('Plain');
    const res = await login(email);
    assert.equal(res.status, 200);
    assert.ok(res.body.token);
    assert.equal(res.body.next, undefined);
  });

  test('the password alone gives no tokens and tells nobody that somebody signed in', async () => {
    const { email, id } = await withTwoSteps('PasswordOnly');
    const mails = mailsTo(email).length;
    const devices = await Session.countDocuments({ user: id });
    const res = await login(email);
    assert.equal(res.status, 200);
    assert.deepEqual(Object.keys(res.body).sort(), ['next', 'ticket']);
    assert.equal(res.body.next, 'code');
    assert.equal(mailsTo(email).length, mails);
    assert.equal(await Session.countDocuments({ user: id }), devices);
    // What came back opens nothing by itself.
    assert.equal((await api('/api/auth/me', {}, res.body.ticket)).status, 401);
  });

  test('a wrong password says the same as for anybody', async () => {
    const { email } = await withTwoSteps('WrongPass');
    const res = await login(email, { password: 'something-else-1' });
    assert.equal(res.status, 401);
    assert.deepEqual(res.body, { error: 'Invalid email or password' });
  });

  test('the code finishes it, and only then does the mail go out', async () => {
    const { email, secret } = await withTwoSteps('WithCode');
    const { ticket } = (await login(email)).body;
    const res = await post('second-step', { ticket, code: shows(secret), device: 'Test phone' });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.user.email, email);
    assert.equal((await api('/api/auth/me', {}, res.body.token)).status, 200);
    assert.match(lastMail(email).subject, /Nova prijava/);
    assert.match(lastMail(email).text, /Test phone/);
  });

  test('a code is good once, and so is every one before it', async () => {
    const { email, secret } = await withTwoSteps('CodeOnce');
    const { ticket } = (await login(email)).body;
    const code = shows(secret);
    const both = await Promise.all([post('second-step', { ticket, code }), post('second-step', { ticket, code })]);
    assert.deepEqual(both.map((r) => r.status).sort(), [200, 400]);
    assert.equal((await post('second-step', { ticket, code: shows(secret, -1) })).status, 400);
  });

  test('a code from a few minutes ago is refused', async () => {
    const { email, secret } = await withTwoSteps('OldCode');
    const { ticket } = (await login(email)).body;
    assert.equal((await post('second-step', { ticket, code: shows(secret, -5) })).status, 400);
  });

  test('one of the ten works once, however it is typed, and the mail counts what is left', async () => {
    const { email, codes, token } = await withTwoSteps('Backup');
    const { ticket } = (await login(email)).body;
    const typed = ` ${codes[3].toLowerCase().replace('-', ' ')} `;
    const both = await Promise.all([post('second-step', { ticket, code: typed }), post('second-step', { ticket, code: typed })]);
    assert.deepEqual(both.map((r) => r.status).sort(), [200, 400]);
    assert.match(lastMail(email).text, /rezervni kod/);
    assert.match(lastMail(email).text, /ostalo: 9/i);
    assert.equal((await state(token)).body.codesLeft, 9);
  });

  test("somebody else's code does not work", async () => {
    const mine = await withTwoSteps('Mine');
    const other = await withTwoSteps('Other');
    const { ticket } = (await login(mine.email)).body;
    assert.equal((await post('second-step', { ticket, code: other.codes[0] })).status, 400);
    assert.equal((await state(other.token)).body.codesLeft, 10);
  });

  test('five wrong codes start a pause, from wherever they come', async () => {
    const { email, secret, codes } = await withTwoSteps('Guessing');
    const { ticket } = (await login(email)).body;
    for (let i = 0; i < 5; i++) assert.equal((await post('second-step', { ticket, code: wrongFor(secret) })).status, 400);
    const res = await post('second-step', { ticket, code: codes[0] });
    assert.equal(res.status, 429);
    assert.equal(res.body.code, 'SLOW_DOWN');
  });

  test('a made-up ticket, an access token, and one from before a new password are refused', async () => {
    const { email, id, secret, token } = await withTwoSteps('Tickets');
    const { ticket } = (await login(email)).body;
    for (const bad of ['nonsense', token, undefined, { $ne: null }]) {
      const res = await post('second-step', { ticket: bad, code: shows(secret) });
      assert.equal(res.status, 400);
      assert.equal(res.body.code, 'START_AGAIN');
    }
    await User.updateOne({ _id: id }, { $inc: { tokenVersion: 1 } });
    assert.equal((await post('second-step', { ticket, code: shows(secret) })).body.code, 'START_AGAIN');
    assert.throws(() => verifyToken(ticket));
  });

  test('an app that does not know the second step is told to update', async () => {
    const { email } = await withTwoSteps('OldApp');
    const res = await login(email, { steps: undefined });
    assert.equal(res.status, 400);
    assert.equal(res.body.code, 'UPDATE_APP');
  });
});

describe('a forgotten password with two steps', () => {
  const forget = async (email) => {
    await post('forgot-password', { email, lang: 'sr' });
    return mailedCode(email);
  };
  const reset = (email, code, more = {}) => post('reset-password', { format: 2, steps: 2, email, code, password: NEW_PASSWORD, ...more });

  test('the mailed code alone changes nothing', async () => {
    const { email, token } = await withTwoSteps('ForgotOne');
    const res = await reset(email, await forget(email));
    assert.equal(res.status, 200);
    assert.deepEqual(Object.keys(res.body).sort(), ['next', 'ticket']);
    assert.equal((await api('/api/auth/me', {}, token)).status, 200, 'nobody was signed out');
    assert.equal((await login(email)).body.next, 'code', 'the old password still holds');
  });

  test('with the second code the new password is set and signs in', async () => {
    const { email, secret, token } = await withTwoSteps('ForgotTwo');
    const { ticket } = (await reset(email, await forget(email))).body;
    const missing = await post('second-step', { ticket, code: shows(secret) });
    assert.equal(missing.status, 400, 'the new password has to come along');
    const weak = await post('second-step', { ticket, code: shows(secret), password: 'short' });
    assert.equal(weak.status, 400);

    const res = await post('second-step', { ticket, code: shows(secret), password: NEW_PASSWORD });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.ok(res.body.token);
    assert.equal((await api('/api/auth/me', {}, token)).status, 401, 'the others are signed out');
    assert.equal((await login(email)).status, 401);
    assert.equal((await login(email, { password: NEW_PASSWORD })).body.next, 'code');
    // The same ticket does not set another one.
    const again = await post('second-step', { ticket, code: shows(secret, 1), password: 'a-second-new-password' });
    assert.equal(again.body.code, 'START_AGAIN');
  });
});
