// What a new password may be, and how it is kept.
const { test, before, after, afterEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const { startTestServer, stopTestServer, api, createUser } = require('./helpers');
const { outbox } = require('../src/utils/mailer');
const passwords = require('../src/utils/passwords');
const leaked = require('../src/utils/leaked');
const User = require('../src/models/User');

before(startTestServer);
after(stopTestServer);

const { ask } = leaked.service;
afterEach(() => {
  leaked.service.ask = ask;
});

const hashOf = (password) => crypto.createHash('sha1').update(password).digest('hex').toUpperCase();
// The service knows these passwords, seen this many times.
function known(list) {
  const asked = [];
  leaked.service.ask = async (start) => {
    asked.push(start);
    const rows = Object.entries(list).filter(([p]) => hashOf(p).startsWith(start));
    return [`${'0'.repeat(35)}:0`, ...rows.map(([p, n]) => `${hashOf(p).slice(5)}:${n}`)].join('\r\n');
  };
  return asked;
}

const post = (path, body, token) => api(`/api/auth/${path}`, { method: 'POST', body }, token);
const change = (user, newPassword, more = {}) =>
  post('change-password', { currentPassword: 'password123', newPassword, ...more }, user.token);
const signIn = (email, password) => post('login', { format: 2, email, password });
const keptFor = async (email) => (await User.findOne({ email }).lean()).passwordHash;
// An account whose password is still kept the way it was before Argon2id.
async function fromBefore(name) {
  const user = await createUser(name);
  await User.updateOne({ email: user.email }, { passwordHash: await bcrypt.hash('password123', 4) });
  return user;
}

describe('a new password', () => {
  test('is twelve characters at least, of any kind', async () => {
    const user = await createUser('Twelve');
    const short = await change(user, 'elevenchars');
    assert.equal(short.status, 400);
    assert.deepEqual({ ...short.body, error: '' }, { error: '', code: 'INVALID', field: 'newPassword', why: 'short', min: 12 });
    assert.equal((await change(user, 'twelve chars')).status, 200);
  });

  test('is 128 characters at most', async () => {
    const user = await createUser('Longest');
    const res = await change(user, 'x'.repeat(129));
    assert.equal(res.status, 400);
    assert.equal(res.body.why, 'long');
    assert.equal(res.body.max, 128);
  });

  // An app used to say which rules it knew, and was held to those.
  test('is held to this whatever the app says about itself', async () => {
    const password = 'correct horse battery';
    known({ [password]: 3 });
    const user = await createUser('AnyApp');
    for (const more of [{}, { rules: 1 }, { rules: 2 }, { rules: null }]) {
      assert.equal((await change(user, 'elevenchars', more)).body.why, 'short', JSON.stringify(more));
      assert.equal((await change(user, password, more)).body.why, 'leaked', JSON.stringify(more));
    }
  });

  test('one from before the rule still signs in', async () => {
    const user = await createUser('Before');
    known({ password123: 99 });
    assert.equal((await signIn(user.email, 'password123')).status, 200);
  });

  test('one that is known to have leaked is refused, wherever it is set', async () => {
    const password = 'correct horse battery';
    known({ [password]: 3 });
    const user = await createUser('Leaked');
    const changed = await change(user, password);
    assert.equal(changed.status, 400);
    assert.equal(changed.body.code, 'INVALID');
    assert.equal(changed.body.why, 'leaked');
    const signUp = await post('register/start', { format: 2, name: 'Leaked', email: user.email, password });
    assert.equal(signUp.body.why, 'leaked');
    assert.equal(signUp.body.field, 'password');

    await post('forgot-password', { email: user.email });
    const code = outbox.filter((m) => m.to === user.email).at(-1).text.match(/\b(\d{6})\b/)[1];
    const body = { format: 2, email: user.email, code };
    assert.equal((await post('reset-password', { ...body, password })).body.why, 'leaked');
    assert.equal((await post('reset-password', { ...body, password: 'another one, longer' })).status, 200, 'the code was not used up');
  });

  test('only the first five characters of its hash leave the server', async () => {
    const asked = known({});
    const user = await createUser('Asked');
    assert.equal((await change(user, 'nobody has seen this')).status, 200);
    assert.deepEqual(asked, [hashOf('nobody has seen this').slice(0, 5)]);
  });

  test('a row the service adds to hide how many there are does not count', async () => {
    known({ 'only made up for padding': 0 });
    const user = await createUser('Padding');
    assert.equal((await change(user, 'only made up for padding')).status, 200);
  });

  test('nobody is kept from setting one when the service does not answer', async () => {
    const realWarn = console.warn;
    const said = [];
    console.warn = (...args) => said.push(args.join(' '));
    try {
      leaked.service.ask = async () => {
        throw new Error('no answer');
      };
      const user = await createUser('ServiceDown');
      assert.equal((await change(user, 'set while it was down')).status, 200);
      assert.equal(said.length, 1);
      assert.ok(!said[0].includes('set while'));
    } finally {
      console.warn = realWarn;
    }
  });
});

describe('how it is kept', () => {
  const ARGON2ID = /^\$argon2id\$v=19\$m=19456,t=2,p=1\$[A-Za-z0-9+/]{22}\$[A-Za-z0-9+/]{43}$/;

  test('both ways are read, and nothing else is', async () => {
    for (const kept of [await bcrypt.hash('one of mine', 4), await passwords.hash('one of mine')]) {
      assert.equal(await passwords.matches('one of mine', kept), true, kept);
      assert.equal(await passwords.matches('One of mine', kept), false, kept);
      assert.equal(await passwords.matches('one of mine', kept.slice(0, -4)), false, kept);
    }
    for (const nothing of [null, undefined, '', '$argon2id$', '$argon2id$v=19$m=19456,t=2,p=1$$', 'plain']) {
      assert.equal(await passwords.matches('one of mine', nothing), false, String(nothing));
      assert.equal(await passwords.matches('', nothing), false, String(nothing));
    }
  });

  test('a long one counts to its end', async () => {
    // bcrypt looks at the first 72 bytes only.
    const long = `${'š'.repeat(60)}A`;
    assert.equal(await passwords.matches(`${long.slice(0, -1)}B`, await passwords.hash(long)), false);
  });

  test('a new one with Argon2id, saying what it was made with, wherever it is set', async () => {
    const user = await createUser('NewWay');
    const signedUp = await keptFor(user.email);
    assert.match(signedUp, ARGON2ID);
    assert.notEqual(signedUp, await passwords.hash('password123'), 'salted');

    assert.equal((await change(user, 'changed in Settings')).status, 200);
    const changed = await keptFor(user.email);
    assert.match(changed, ARGON2ID);
    assert.notEqual(changed, signedUp);

    await post('forgot-password', { email: user.email });
    const code = outbox.filter((m) => m.to === user.email).at(-1).text.match(/\b(\d{6})\b/)[1];
    assert.equal((await post('reset-password', { format: 2, email: user.email, code, password: 'set with a code' })).status, 200);
    assert.match(await keptFor(user.email), ARGON2ID);
    assert.equal((await signIn(user.email, 'set with a code')).status, 200);
  });

  test('signing in moves one from before, and signs nobody out', async () => {
    const user = await fromBefore('Moves');
    assert.equal((await signIn(user.email, 'wrong-one')).status, 401);
    assert.match(await keptFor(user.email), /^\$2/, 'not by a wrong one');
    assert.equal((await signIn(user.email, 'password123')).status, 200);
    const moved = await keptFor(user.email);
    assert.match(moved, ARGON2ID);
    assert.equal((await signIn(user.email, 'password123')).status, 200);
    assert.equal(await keptFor(user.email), moved, 'once');
    assert.equal((await api('/api/auth/me', {}, user.token)).status, 200, 'the other phone stays signed in');
  });

  test('one from before is changed by whoever knows it, without signing in again', async () => {
    const user = await fromBefore('Changes');
    assert.equal((await post('change-password', { currentPassword: 'wrong-one', newPassword: 'the newer password' }, user.token)).status, 401);
    assert.equal((await change(user, 'the newer password')).status, 200);
    assert.match(await keptFor(user.email), ARGON2ID);
  });

  test('a password changed at that very moment is not put back', async () => {
    const user = await fromBefore('AtOnce');
    const newer = await bcrypt.hash('the newer password', 4);
    const real = passwords.hash;
    passwords.hash = async (password) => {
      await User.updateOne({ email: user.email }, { passwordHash: newer });
      return real(password);
    };
    try {
      await signIn(user.email, 'password123');
    } finally {
      passwords.hash = real;
    }
    assert.equal(await keptFor(user.email), newer);
  });
});
