const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const { startTestServer, stopTestServer, api, createUser, removeLater, uniqueEmail } = require('./helpers');
const Session = require('../src/models/Session');
const User = require('../src/models/User');
const { outbox } = require('../src/utils/mailer');

before(startTestServer);
after(stopTestServer);

const PASSWORD = 'password123';
const post = (path, body, token) => api(`/api/auth/${path}`, { method: 'POST', body }, token);
const me = (token) => api('/api/auth/me', {}, token);
const renew = (refreshToken) => post('refresh', { refreshToken });
const claims = (token) => jwt.decode(token);

async function signIn(email, device = 'Pixel 7') {
  const res = await post('login', { email, password: PASSWORD, format: 2, device });
  assert.equal(res.status, 200);
  return res.body;
}
async function person(name) {
  const made = await createUser(name);
  return { ...made, phone: await signIn(made.email) };
}
const refused = (res, code) => {
  assert.equal(res.status, 401);
  assert.equal(res.body.code, code);
};
// Moves what the server remembers about the last renewal into the past.
const longAgo = (token) => Session.updateOne({ _id: claims(token).sid }, { rotatedAt: new Date(Date.now() - 10 * 60 * 1000) });

describe('signing in', () => {
  test('gives a short token and a long one, without the name inside', async () => {
    const { phone } = await person('SessIn');
    const inside = claims(phone.token);
    assert.equal(inside.exp - inside.iat, 15 * 60);
    assert.equal(inside.name, undefined);
    assert.ok(inside.iss && inside.aud);
    assert.equal((await me(phone.token)).status, 200);
    assert.ok(phone.refreshToken.length > 40);
  });

  test('the long token is not kept as it is, nor accepted as the short one', async () => {
    const { phone } = await person('SessHash');
    const row = JSON.stringify(await Session.findById(claims(phone.token).sid).lean());
    assert.ok(!row.includes(phone.refreshToken.split('.')[1]));
    assert.equal((await me(phone.refreshToken)).status, 401);
  });

  test('an app from before sessions is told to update, before anything is done', async () => {
    const toUpdate = (res) => {
      assert.equal(res.status, 400);
      assert.equal(res.body.code, 'UPDATE_APP');
      assert.match(res.body.error, /otvori ponovo.*open it again/s, 'the old app shows these words as they are');
      assert.equal(res.body.token, undefined);
    };
    const { email } = await createUser('SessOld');
    toUpdate(await post('login', { email, password: PASSWORD }));
    toUpdate(await post('login', { email, password: 'not-the-one' }));

    const fresh = uniqueEmail('sessoldnew');
    removeLater(fresh);
    toUpdate(await post('register', { name: 'Old', email: fresh, password: PASSWORD }));
    assert.equal(await User.countDocuments({ email: fresh }), 0, 'no account is left behind');

    await post('forgot-password', { email });
    const code = [...outbox].reverse().find((m) => m.to === email).text.match(/\b(\d{6})\b/)[1];
    toUpdate(await post('reset-password', { email, code, password: 'after-the-mail' }));
    const res = await post('reset-password', { email, code, password: 'after-the-mail', format: 2 });
    assert.equal(res.status, 200, 'and the code is still good');
  });

  test('a token from before sessions is refused everywhere', async () => {
    const { user, token } = await createUser('SessBefore');
    const before = jwt.sign({ sub: user.id, name: user.name, tv: 0 }, process.env.JWT_SECRET, { expiresIn: '30d' });
    assert.equal((await me(token)).status, 200);
    for (const path of ['auth/me', 'auth/sessions', 'expenses', 'households']) {
      assert.equal((await api(`/api/${path}`, {}, before)).status, 401, path);
    }
    for (const path of ['session', 'logout', 'sessions/end-others']) {
      assert.ok([401, 404].includes((await post(path, {}, before)).status), path);
    }
    assert.equal(await Session.countDocuments({ user: user.id }), 1, 'and gets no session for it');
  });

  test('registering and a new password by mail give both as well', async () => {
    const { email } = await createUser('SessMail');
    await post('forgot-password', { email });
    const code = [...outbox].reverse().find((m) => m.to === email).text.match(/\b(\d{6})\b/)[1];
    const res = await post('reset-password', { email, code, password: 'after-the-mail', format: 2, device: 'Pixel 7' });
    assert.equal(res.status, 200);
    assert.equal((await me(res.body.token)).status, 200);
    assert.equal((await renew(res.body.refreshToken)).status, 200);
  });

  test('a token of another make is refused', async () => {
    const { phone } = await person('SessForged');
    const { sub, sid, g, tv } = claims(phone.token);
    const sign = (options) => jwt.sign({ sub, sid, g, tv }, process.env.JWT_SECRET, { expiresIn: 60, ...options });
    assert.equal((await me(sign({}))).status, 401, 'nobody named');
    assert.equal((await me(sign({ issuer: 'pond-keep', audience: 'pond-keep-app', algorithm: 'HS512' }))).status, 401, 'another algorithm');
    assert.equal((await me(sign({ issuer: 'pond-keep', audience: 'pond-keep-app' }))).status, 200, 'the test itself is right');
  });
});

describe('renewing', () => {
  test('gives new ones, and the time starts over', async () => {
    const { phone } = await person('Renew');
    const sid = claims(phone.token).sid;
    await Session.updateOne({ _id: sid }, { expiresAt: new Date(Date.now() + 60 * 60 * 1000) });
    const res = await renew(phone.refreshToken);
    assert.equal(res.status, 200);
    assert.notEqual(res.body.refreshToken, phone.refreshToken);
    assert.equal(claims(res.body.token).sid, sid, 'the same device');
    assert.equal((await me(res.body.token)).status, 200);
    assert.ok((await Session.findById(sid)).expiresAt - Date.now() > 29 * 24 * 60 * 60 * 1000);
  });

  test('asked again after a lost answer, however late, it gives the same one', async () => {
    const { phone } = await person('RenewLost');
    const lost = await renew(phone.refreshToken);
    await longAgo(phone.token);
    const again = await renew(phone.refreshToken);
    assert.equal(again.status, 200);
    assert.equal(again.body.refreshToken, lost.body.refreshToken);
    assert.equal((await renew(again.body.refreshToken)).status, 200, 'and the chain goes on');
  });

  test('many at the same moment do not sign the phone out', async () => {
    const { phone } = await person('RenewMany');
    const all = await Promise.all(Array.from({ length: 8 }, () => renew(phone.refreshToken)));
    assert.deepEqual(all.map((r) => r.status), Array(8).fill(200));
    assert.equal(new Set(all.map((r) => r.body.refreshToken)).size, 1);
    assert.equal((await me(all[3].body.token)).status, 200);
    assert.equal((await renew(all[5].body.refreshToken)).status, 200);
  });

  test('a repeat that arrives just after the answer was used is let through', async () => {
    const { phone } = await person('RenewLate');
    const next = (await renew(phone.refreshToken)).body;
    await me(next.token);
    assert.equal((await renew(phone.refreshToken)).body.refreshToken, next.refreshToken);
    assert.equal((await me(next.token)).status, 200);
  });

  test('an old one used by somebody else ends that device, and only that one', async () => {
    const { email, phone } = await person('RenewCopy');
    const tablet = await signIn(email, 'Tablet');
    const next = (await renew(phone.refreshToken)).body;
    await me(next.token);
    await longAgo(next.token);
    refused(await renew(phone.refreshToken), 'session-ended');
    refused(await me(next.token), 'session-ended');
    refused(await renew(next.refreshToken), 'session-ended');
    assert.equal((await me(tablet.token)).status, 200);
  });

  test('two steps old is a copy, even right away', async () => {
    const { phone } = await person('RenewTwo');
    const second = (await renew(phone.refreshToken)).body;
    const third = (await renew(second.refreshToken)).body;
    refused(await renew(phone.refreshToken), 'session-ended');
    refused(await me(third.token), 'session-ended');
  });

  test('after thirty days without use there is nothing to renew', async () => {
    const { phone } = await person('RenewOver');
    await Session.updateOne({ _id: claims(phone.token).sid }, { expiresAt: new Date(Date.now() - 1000) });
    refused(await renew(phone.refreshToken), 'session-ended');
  });

  test('nonsense is refused and ends nothing', async () => {
    const { phone } = await person('RenewBad');
    for (const bad of [undefined, null, '', 'x', 'a.b', { $ne: null }, ['a'], 'x'.repeat(5000), claims(phone.token).sid]) {
      assert.equal((await renew(bad)).status, 401);
    }
    assert.equal((await renew(phone.refreshToken)).status, 200);
  });

  test('an expired short token says that it only expired', async () => {
    const { phone } = await person('RenewExp');
    const { sub, sid, g, tv } = claims(phone.token);
    const old = jwt.sign({ sub, sid, g, tv }, process.env.JWT_SECRET, { expiresIn: -10, issuer: 'pond-keep', audience: 'pond-keep-app' });
    refused(await me(old), 'token-expired');
  });
});

describe('signing out', () => {
  test('ends it on the server at once, and only on that device', async () => {
    const { email, phone } = await person('Out');
    const tablet = await signIn(email, 'Tablet');
    assert.equal((await me(phone.token)).status, 200, 'remembered by the server');
    assert.equal((await post('logout', {}, phone.token)).status, 200);
    refused(await me(phone.token), 'session-ended');
    refused(await renew(phone.refreshToken), 'session-ended');
    assert.equal((await me(tablet.token)).status, 200);
  });
});

describe('a new password', () => {
  test('keeps the phone that changed it, and tells the others why', async () => {
    const { email, phone } = await person('Pass');
    const tablet = await signIn(email, 'Tablet');
    const res = await post('change-password', { currentPassword: PASSWORD, newPassword: 'changed-pass-1' }, phone.token);
    assert.equal(res.status, 200);
    assert.equal((await me(res.body.token)).status, 200);
    refused(await me(tablet.token), 'password-changed');
    refused(await renew(tablet.refreshToken), 'password-changed');
    assert.equal((await renew(phone.refreshToken)).status, 200, 'even when the answer with the new token was lost');
  });
});

describe('the list of devices', () => {
  const list = async (token) => (await api('/api/auth/sessions', {}, token)).body.sessions;
  const end = (id, token) => api(`/api/auth/sessions/${id}`, { method: 'DELETE' }, token);

  test('shows one\'s own, this one marked, and nothing secret', async () => {
    const { email, phone } = await person('List');
    const other = await person('ListOther');
    await me(other.phone.token);
    const tablet = await signIn(email, 'Tablet');
    await me(tablet.token);
    const rows = await list(phone.token);
    assert.deepEqual(rows.map((r) => [r.device, r.current]).sort(), [['Pixel 7', true], ['Tablet', false]]);
    assert.deepEqual(Object.keys(rows[0]).sort(), ['createdAt', 'current', 'device', 'id', 'lastUsedAt']);
    assert.equal(rows[0].current, true, 'this one first');
  });

  test('ends one of them, never somebody else\'s', async () => {
    const { email, phone } = await person('End');
    const stranger = await person('EndOther');
    const tablet = await signIn(email, 'Tablet');
    assert.equal((await end(claims(stranger.phone.token).sid, phone.token)).status, 404);
    assert.equal((await me(stranger.phone.token)).status, 200);
    assert.equal((await end('nonsense', phone.token)).status, 400);
    assert.equal((await end(claims(tablet.token).sid, phone.token)).status, 200);
    refused(await me(tablet.token), 'session-ended');
    assert.equal((await me(phone.token)).status, 200);
  });

  test('ends all the others', async () => {
    const { email, phone } = await person('EndAll');
    const tablet = await signIn(email, 'Tablet');
    const res = await post('sessions/end-others', {}, phone.token);
    assert.equal(res.status, 200);
    assert.equal((await me(res.body.token)).status, 200);
    refused(await me(tablet.token), 'session-ended');
    assert.equal((await renew(phone.refreshToken)).status, 200);
    assert.equal((await list(res.body.token)).length, 1);
  });

  test('a device signed out by a new password is not on it', async () => {
    const { email, phone } = await person('ListPass');
    await me((await signIn(email, 'Tablet')).token);
    const res = await post('change-password', { currentPassword: PASSWORD, newPassword: 'changed-pass-1' }, phone.token);
    assert.equal((await list(res.body.token)).length, 1);
  });

  test('a name that is no name becomes none', async () => {
    const { email } = await createUser('ListName');
    for (const device of [undefined, 7, { a: 1 }, 'x'.repeat(500), '\u0000\u202e']) {
      const { token } = await signIn(email, device);
      const [row] = (await list(token)).filter((r) => r.current);
      assert.ok(row.device === null || row.device.length <= 60, JSON.stringify(row.device));
      assert.equal(typeof row.device === 'string' && /[\u0000\u202e]/.test(row.device), false);
    }
  });

  test('twenty devices at most: the one unused the longest goes', async () => {
    const { email, phone } = await person('Cap');
    const user = await User.findOne({ email });
    await Session.insertMany(
      Array.from({ length: 19 }, (_, i) => ({ user: user._id, family: `cap-${user._id}-${i}`, refreshHash: 'x', lastUsedAt: new Date(Date.now() + 1000 + i), expiresAt: new Date(Date.now() + 1e7) }))
    );
    const last = await signIn(email, 'Last');
    assert.equal(await Session.countDocuments({ user: user._id }), 20);
    refused(await me(phone.token), 'session-ended');
    assert.equal((await me(last.token)).status, 200);
  });
});
