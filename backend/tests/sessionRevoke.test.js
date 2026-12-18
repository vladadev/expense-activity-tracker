const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const { startTestServer, stopTestServer, api, createUser } = require('./helpers');
const { outbox } = require('../src/utils/mailer');

before(startTestServer);
after(stopTestServer);

const me = (token) => api('/api/households', {}, token);

function lastCodeFor(email) {
  const mail = [...outbox].reverse().find((m) => m.to === email);
  return mail ? mail.text.match(/\b(\d{6})\b/)[1] : null;
}

describe('a new password ends the other sessions', () => {
  test('after a reset, a token from before is refused and the new one works', async () => {
    const { token: old, email } = await createUser('RevokeReset');
    assert.equal((await me(old)).status, 200);

    await api('/api/auth/forgot-password', { method: 'POST', body: { email } });
    const res = await api('/api/auth/reset-password', {
      method: 'POST',
      body: { email, code: lastCodeFor(email), password: 'after-reset-pass' },
    });
    assert.equal(res.status, 200);

    const refused = await me(old);
    assert.equal(refused.status, 401, 'the phone signed in before the reset is signed out');
    assert.equal(refused.body.code, 'password-changed', 'says why, so the app can tell the person');
    assert.equal((await me(res.body.token)).status, 200, 'the token the reset returned works');
  });

  test('after a change, other tokens are refused and the caller gets a working one back', async () => {
    const { token: here, email } = await createUser('RevokeChange');
    const login = await api('/api/auth/login', { method: 'POST', body: { email, password: 'password123' } });
    const otherPhone = login.body.token;

    const res = await api(
      '/api/auth/change-password',
      { method: 'POST', body: { currentPassword: 'password123', newPassword: 'changed-pass-1' } },
      here
    );
    assert.equal(res.status, 200);
    assert.ok(res.body.token, 'returns a fresh token for the phone that changed it');

    assert.equal((await me(otherPhone)).status, 401, 'the other phone is signed out');
    assert.equal((await me(here)).status, 401, 'the old token of this phone is spent too');
    assert.equal((await me(res.body.token)).status, 200, 'the fresh token works');
  });

  test('a token issued before versions existed still works while the password is unchanged', async () => {
    const { user } = await createUser('RevokeLegacy');
    const legacy = jwt.sign({ sub: user.id, name: user.name }, process.env.JWT_SECRET, { expiresIn: '30d' });
    assert.equal((await me(legacy)).status, 200);
  });
});
