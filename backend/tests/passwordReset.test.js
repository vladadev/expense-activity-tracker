const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer, stopTestServer, api, createUser } = require('./helpers');
const { outbox } = require('../src/utils/mailer');
const MailedCode = require('../src/models/MailedCode');
const { idFor } = require('../src/utils/mailedCodes');

before(startTestServer);
after(stopTestServer);

function lastCodeFor(email) {
  const mail = [...outbox].reverse().find((m) => m.to === email);
  if (!mail) return null;
  const m = mail.text.match(/\b(\d{6})\b/);
  return m ? m[1] : null;
}

const forgot = (email, lang = 'sr') => api('/api/auth/forgot-password', { method: 'POST', body: { email, lang } });
const reset = (email, code, password) =>
  api('/api/auth/reset-password', { method: 'POST', body: { format: 2, email, code, password } });

describe('forgotten password', () => {
  test('sends a six-digit code to an existing account', async () => {
    const { email } = await createUser('ResetSend');
    const res = await forgot(email);
    assert.equal(res.status, 200);
    assert.match(lastCodeFor(email) || '', /^\d{6}$/);
  });

  test('answers the same for an unknown email and sends nothing', async () => {
    const before = outbox.length;
    const res = await forgot('nobody-here-reset@example.com');
    assert.equal(res.status, 200);
    assert.equal(outbox.length, before);
  });

  test('the right code sets the new password and signs in', async () => {
    const { email } = await createUser('ResetOk');
    await forgot(email);
    const res = await reset(email, lastCodeFor(email), 'a-brand-new-pass');
    assert.equal(res.status, 200);
    assert.ok(res.body.token, 'returns a session token');
    assert.equal(res.body.user.email, email);

    const withNew = await api('/api/auth/login', { method: 'POST', body: { format: 2, email, password: 'a-brand-new-pass' } });
    assert.equal(withNew.status, 200);
    const withOld = await api('/api/auth/login', { method: 'POST', body: { format: 2, email, password: 'password123' } });
    assert.equal(withOld.status, 401);
  });

  test('a code works only once', async () => {
    const { email } = await createUser('ResetOnce');
    await forgot(email);
    const code = lastCodeFor(email);
    assert.equal((await reset(email, code, 'first-new-pass')).status, 200);
    assert.equal((await reset(email, code, 'second-new-pass')).status, 400);
  });

  test('a wrong code is refused, and five wrong tries burn the code', async () => {
    const { email } = await createUser('ResetWrong');
    await forgot(email);
    const code = lastCodeFor(email);
    const wrong = code === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i += 1) {
      assert.equal((await reset(email, wrong, 'whatever-pass')).status, 400);
    }
    assert.equal((await reset(email, code, 'whatever-pass')).status, 400, 'right code after five misses');
  });

  test('an expired code is refused', async () => {
    const { email } = await createUser('ResetOld');
    await forgot(email);
    await MailedCode.updateOne({ _id: idFor('reset', email) }, { expiresAt: new Date(Date.now() - 1000) });
    assert.equal((await reset(email, lastCodeFor(email), 'too-late-pass')).status, 400);
  });

  test('a second request within a minute sends no second mail', async () => {
    const { email } = await createUser('ResetTwice');
    await forgot(email);
    const count = outbox.filter((m) => m.to === email).length;
    assert.equal((await forgot(email)).status, 200);
    assert.equal(outbox.filter((m) => m.to === email).length, count);
  });

  test('a new password shorter than 8 characters is refused', async () => {
    const { email } = await createUser('ResetShort');
    await forgot(email);
    assert.equal((await reset(email, lastCodeFor(email), 'abc')).status, 400);
  });

  test('the mail is in English when asked', async () => {
    const { email } = await createUser('ResetEn');
    await forgot(email, 'en');
    const mail = [...outbox].reverse().find((m) => m.to === email);
    assert.match(mail.subject, /password/i);
  });
});
