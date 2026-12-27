const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer, stopTestServer, api, createUser } = require('./helpers');
const { outbox } = require('../src/utils/mailer');
const User = require('../src/models/User');
const MailedCode = require('../src/models/MailedCode');
const { idFor } = require('../src/utils/mailedCodes');

before(startTestServer);
after(stopTestServer);

const mailsTo = (email) => outbox.filter((m) => m.to === email);
const lastCode = (email) => mailsTo(email).at(-1).text.match(/\b(\d{6})\b/)[1];
const wrongFor = (code) => (code === '000000' ? '111111' : '000000');
const forgot = (email) => api('/api/auth/forgot-password', { method: 'POST', body: { email } });
const reset = (email, code, password = 'a-brand-new-pass') =>
  api('/api/auth/reset-password', { method: 'POST', body: { format: 2, email, code, password } });
// The minute between two codes is not what these tests are about.
const kept = (email) => MailedCode.findById(idFor('reset', email)).lean();
const change = (email, fields) => MailedCode.updateOne({ _id: idFor('reset', email) }, fields);
const minutePasses = (email) => change(email, { sentAt: new Date(Date.now() - 61 * 1000) });
const times = (n, fn) => Promise.all(Array.from({ length: n }, (_, i) => fn(i)));

test('forty wrong tries at once: five are looked at, and then the code is dead', async () => {
  const { email } = await createUser('Parallel');
  await forgot(email);
  const code = lastCode(email);
  const answers = await times(40, () => reset(email, wrongFor(code)));
  assert.ok(answers.every((r) => r.status === 400));
  assert.equal((await kept(email)).tries, 5, 'exactly five were compared with the code');
  assert.equal((await reset(email, code)).status, 400, 'the right code no longer works');
});

test('the same right code sent twice at once works once', async () => {
  const { email } = await createUser('Double');
  await forgot(email);
  const code = lastCode(email);
  const answers = await times(4, (i) => reset(email, code, `new-password-${i}`));
  assert.equal(answers.filter((r) => r.status === 200).length, 1);
  const { tokenVersion } = await User.findOne({ email });
  assert.equal(tokenVersion, 1, 'the password was set once');
});

test('a new code does not bring back a full set of tries: ten a day', async () => {
  const { email } = await createUser('DailyTries');
  for (let round = 0; round < 3; round += 1) {
    await minutePasses(email);
    await forgot(email);
    const code = mailsTo(email).length ? lastCode(email) : '123456';
    await times(5, () => reset(email, wrongFor(code)));
  }
  assert.equal((await kept(email)).wrong, 10);
  assert.equal(mailsTo(email).length, 2, 'no code is mailed that could not be used');
});

test('five codes a day, also when asked for all at once, and a fresh start the next day', async () => {
  const { email } = await createUser('DailyCodes');
  await times(6, () => forgot(email));
  assert.equal(mailsTo(email).length, 1, 'at once: one');
  for (let i = 0; i < 6; i += 1) {
    await minutePasses(email);
    assert.equal((await forgot(email)).status, 200, 'the answer never says a limit was reached');
  }
  assert.equal(mailsTo(email).length, 5);

  await change(email, { windowStartedAt: new Date(Date.now() - 25 * 60 * 60 * 1000) });
  await minutePasses(email);
  await forgot(email);
  assert.equal(mailsTo(email).length, 6);
  assert.equal((await reset(email, lastCode(email))).status, 200);
});
