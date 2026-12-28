// Signing up in two steps: the form, and then the code that was mailed.
const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer, stopTestServer, api, createUser, removeLater, uniqueEmail } = require('./helpers');
const { outbox } = require('../src/utils/mailer');
const { idFor } = require('../src/utils/mailedCodes');
const MailedCode = require('../src/models/MailedCode');
const User = require('../src/models/User');

before(startTestServer);
after(stopTestServer);

const PASSWORD = 'four words make this one';
const mailsTo = (email) => outbox.filter((m) => m.to === email);
const codeFor = (email) => mailsTo(email).at(-1).text.match(/\b(\d{6})\b/)[1];
const wrongFor = (code) => (code === '000000' ? '111111' : '000000');
const start = (email, more = {}) =>
  api('/api/auth/register/start', { method: 'POST', body: { format: 2, rules: 2, name: 'Nada', email, password: PASSWORD, ...more } });
const finish = (email, code, more = {}) =>
  api('/api/auth/register/finish', { method: 'POST', body: { format: 2, rules: 2, name: 'Nada', email, password: PASSWORD, code, ...more } });
const newcomer = () => {
  const email = uniqueEmail('nada');
  removeLater(email);
  return email;
};

// The app inside the 1.3.0 installer still asks this way, until it has loaded
// its first update.
test('in one step, without a code, nobody gets an account or hears of one', async () => {
  const { email: taken } = await createUser('Taken');
  const free = newcomer();
  const inOneStep = (email, more) => api('/api/auth/register', { method: 'POST', body: { name: 'Nada', email, password: PASSWORD, ...more } });
  for (const more of [{ format: 2, rules: 2 }, { format: 2 }, {}]) {
    const res = await inOneStep(free, more);
    assert.equal(res.status, 400);
    assert.equal(res.body.code, 'UPDATE_APP');
    assert.match(res.body.error, /otvori ponovo.*open it again/s, 'the old app shows these words as they are');
    assert.deepEqual(await inOneStep(taken, more), res);
  }
  assert.equal(await User.countDocuments({ email: free }), 0);
});

describe('the first step', () => {
  test('mails a code and makes nothing yet', async () => {
    const email = newcomer();
    const res = await start(email);
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { ok: true });
    assert.match(codeFor(email), /^\d{6}$/);
    assert.equal(await User.countDocuments({ email }), 0);
  });

  test('answers the same when there is an account, and says so in the mail alone', async () => {
    const { email } = await createUser('Already');
    const res = await start(email);
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { ok: true });
    assert.equal(mailsTo(email).length, 1);
    const [{ subject, text }] = mailsTo(email);
    assert.match(subject, /Već imaš nalog/);
    assert.match(text, /Already/, 'by the name on the account, not the one just typed');
    assert.doesNotMatch(text, /Nada|\d{6}/);
  });

  test('a form that would be refused is refused here, before a mail goes out', async () => {
    const email = newcomer();
    assert.equal((await start(email, { name: ' ' })).status, 400);
    assert.equal((await start(email, { password: 'short' })).status, 400);
    assert.equal((await start('not an address')).status, 400);
    assert.equal((await start({ $ne: null })).status, 400);
    assert.equal(mailsTo(email).length, 0);
  });

  test('one mail a minute and five a day', async () => {
    const email = newcomer();
    await Promise.all([start(email), start(email), start(email)]);
    assert.equal(mailsTo(email).length, 1);
    for (let i = 0; i < 6; i++) {
      await MailedCode.updateOne({ _id: idFor('signup', email) }, { sentAt: new Date(Date.now() - 61 * 1000) });
      assert.equal((await start(email)).status, 200);
    }
    assert.equal(mailsTo(email).length, 5);
  });

  test('the mail is in the language of the app', async () => {
    const email = newcomer();
    await start(email, { lang: 'en' });
    assert.match(mailsTo(email)[0].subject, /code/i);
  });
});

describe('the second step', () => {
  test('the right code makes the account, with a household, and signs in', async () => {
    const email = newcomer();
    await start(email, { lang: 'en' });
    const res = await finish(email, codeFor(email), { email: ` ${email.toUpperCase()} `, lang: 'en', device: 'Pixel 7' });
    assert.equal(res.status, 201);
    assert.equal(res.body.user.email, email);
    assert.equal(res.body.user.name, 'Nada');
    assert.ok(res.body.user.household);
    assert.ok(res.body.refreshToken);
    const categories = await api('/api/categories?scope=expense', {}, res.body.token);
    assert.ok(categories.body.categories.length > 0);
    const kept = await User.findOne({ email }).lean();
    assert.ok(kept.emailConfirmedAt);
    assert.equal(kept.lang, 'en');
    assert.equal((await api('/api/auth/login', { method: 'POST', body: { format: 2, email, password: PASSWORD } })).status, 200);
  });

  test('a wrong code, and one never asked for, are answered the same and make nothing', async () => {
    const [asked, never] = [newcomer(), newcomer()];
    await start(asked);
    const wrong = await finish(asked, wrongFor(codeFor(asked)));
    const none = await finish(never, '123456');
    assert.equal(wrong.status, 400);
    assert.equal(wrong.body.code, 'BAD_CODE');
    assert.deepEqual(none, wrong);
    assert.equal(await User.countDocuments({ email: { $in: [asked, never] } }), 0);
  });

  test('five wrong ones and the code is dead', async () => {
    const email = newcomer();
    await start(email);
    const code = codeFor(email);
    await Promise.all(Array.from({ length: 8 }, () => finish(email, wrongFor(code))));
    assert.equal((await finish(email, code)).status, 400);
  });

  test('the same right code sent several times at once makes one account', async () => {
    const email = newcomer();
    await start(email);
    const code = codeFor(email);
    const answers = await Promise.all([1, 2, 3, 4].map(() => finish(email, code)));
    assert.equal(answers.filter((r) => r.status === 201).length, 1);
    assert.equal(await User.countDocuments({ email }), 1);
  });

  test('a code for a new password does not make an account, nor the other way round', async () => {
    const { email } = await createUser('OtherCode');
    await api('/api/auth/forgot-password', { method: 'POST', body: { email } });
    assert.equal((await finish(email, codeFor(email))).body.code, 'BAD_CODE');
  });

  // Whoever has the code has the mailbox, so this one may be told.
  test('an account made in the meantime stays as it is', async () => {
    const email = newcomer();
    await start(email);
    const code = codeFor(email);
    await createUser('Earlier', email);
    const res = await finish(email, code);
    assert.equal(res.status, 409);
    assert.equal(res.body.code, 'TAKEN');
    assert.equal((await User.findOne({ email })).name, 'Earlier');
  });

  test('the form is checked again, and a refusal does not use up the code', async () => {
    const email = newcomer();
    await start(email);
    const code = codeFor(email);
    assert.equal((await finish(email, code, { password: 'short' })).status, 400);
    assert.equal((await finish(email, 123456)).status, 400);
    assert.equal((await finish(email, code)).status, 201);
  });
});
