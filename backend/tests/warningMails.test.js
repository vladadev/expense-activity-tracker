// What people are told by mail, so that they hear of it when the phone that
// would have told them is the one that was taken.
const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer, stopTestServer, api, bring, createUser } = require('./helpers');
const mailer = require('../src/utils/mailer');
const User = require('../src/models/User');

before(startTestServer);
after(stopTestServer);

const mailsTo = (email) => mailer.outbox.filter((m) => m.to === email);
const subjects = (email) => mailsTo(email).map((m) => m.subject);
const post = (path, body, token) => api(`/api/auth/${path}`, { method: 'POST', body }, token);
const signIn = (email, more = {}) => post('login', { format: 2, email, password: 'password123', ...more });

describe('a sign-in', () => {
  test('is mailed, with the device', async () => {
    const { email } = await createUser('Signer');
    assert.deepEqual(subjects(email), [], 'signing up is not');
    assert.equal((await signIn(email, { device: 'Pixel 7' })).status, 200);
    assert.deepEqual(subjects(email), ['Nova prijava na tvoj nalog']);
    assert.match(mailsTo(email)[0].text, /Zdravo Signer,.*Pixel 7/s);
  });

  test('without a name for the device it says so, and a made-up name brings no lines of its own', async () => {
    const { email } = await createUser('Nameless');
    await signIn(email);
    await signIn(email, { device: 'Phone\n\nCall this number' });
    for (const { text } of mailsTo(email)) assert.match(text, /nepoznat uređaj/);
    assert.equal(mailsTo(email).length, 2);
  });

  test('a refused one is not', async () => {
    const { email } = await createUser('Refused');
    assert.equal((await signIn(email, { password: 'wrong-one' })).status, 401);
    assert.deepEqual(subjects(email), []);
  });

  test('is told in the language chosen in the app, whatever the screen before it was in', async () => {
    const { email, token } = await createUser('English');
    const choose = (lang) => api('/api/auth/lang', { method: 'PUT', body: { lang } }, token);
    assert.equal((await choose('en')).status, 200);
    for (const lang of ['xx', null, { $ne: null }]) assert.equal((await choose(lang)).status, 400);
    assert.equal((await api('/api/auth/me', {}, token)).body.user.lang, 'en');

    const res = await signIn(email, { lang: 'sr' });
    assert.equal(res.body.user.lang, 'en');
    await post('forgot-password', { email, lang: 'sr' });
    assert.deepEqual(subjects(email), ['New sign-in to your account', 'Your code for a new password']);
  });

  test('does not wait for the mail, nor fail with it', async () => {
    const { email } = await createUser('NoWait');
    const real = mailer.sendMail;
    const realError = console.error;
    console.error = () => {};
    mailer.sendMail = async () => {
      throw new Error('no mail today');
    };
    try {
      assert.equal((await signIn(email)).status, 200);
    } finally {
      mailer.sendMail = real;
      console.error = realError;
    }
  });
});

describe('a new password', () => {
  test('is mailed when it was changed in the app', async () => {
    const { email, token } = await createUser('Changer');
    const wrong = { currentPassword: 'wrong-one', newPassword: 'a-brand-new-pass' };
    assert.equal((await post('change-password', wrong, token)).status, 401);
    assert.deepEqual(subjects(email), []);
    assert.equal((await post('change-password', { ...wrong, currentPassword: 'password123' }, token)).status, 200);
    assert.deepEqual(subjects(email), ['Lozinka je promenjena']);
    assert.ok(!mailsTo(email)[0].text.includes('a-brand-new-pass'));
  });

  test('and when it was set with a code, as one mail', async () => {
    const { email } = await createUser('Resetter');
    await post('forgot-password', { email });
    const code = mailsTo(email)[0].text.match(/\b(\d{6})\b/)[1];
    const res = await post('reset-password', { format: 2, email, code, password: 'a-brand-new-pass' });
    assert.equal(res.status, 200);
    assert.deepEqual(subjects(email), ['Kod za novu lozinku', 'Lozinka je promenjena']);
  });
});

describe('a new member', () => {
  test('is mailed to the owner, also when somebody else let them in', async () => {
    const owner = await createUser('Olga');
    const member = await createUser('Milan');
    const guest = await createUser('Gost');
    await User.updateOne({ email: owner.email }, { lang: 'en' });
    const home = owner.user.household;
    await bring(owner.token, member.token, home);
    await bring(member.token, guest.token, home);

    assert.deepEqual(subjects(owner.email), ['A new member in your household', 'A new member in your household']);
    const [first, second] = mailsTo(owner.email);
    assert.match(first.text, /Hi Olga,.*Milan.*Olga/s);
    assert.match(second.text, /Hi Olga,.*Gost.*Milan/s);
    assert.deepEqual([...subjects(member.email), ...subjects(guest.email)], []);
  });
});
