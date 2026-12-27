// Whether an address has an account is nobody's business but its owner's.
process.env.REFUSAL_MS_IN_TESTS = '700';

const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer, stopTestServer, api, createUser, uniqueEmail } = require('./helpers');
const mailer = require('../src/utils/mailer');
const passwords = require('../src/utils/passwords');
const { settled } = require('../src/utils/background');
const { idFor } = require('../src/utils/mailedCodes');
const MailedCode = require('../src/models/MailedCode');

let baseUrl;
before(async () => {
  ({ baseUrl } = await startTestServer());
});
after(stopTestServer);

const mailsTo = (email) => mailer.outbox.filter((m) => m.to === email);
const codeFor = (email) => mailsTo(email).at(-1).text.match(/\b(\d{6})\b/)[1];
const signIn = (email, password) => api('/api/auth/login', { method: 'POST', body: { format: 2, email, password } });
const forgot = (email) => api('/api/auth/forgot-password', { method: 'POST', body: { email } });
const reset = (email, code) =>
  api('/api/auth/reset-password', { method: 'POST', body: { format: 2, email, code, password: 'a-brand-new-pass' } });

describe('signing in', () => {
  test('an address without an account costs one comparison, as a wrong password does', async () => {
    const { email } = await createUser('Compared');
    const real = passwords.matches;
    let compared = 0;
    passwords.matches = (...args) => {
      compared += 1;
      return real(...args);
    };
    try {
      assert.equal((await signIn(email, 'wrong-one')).status, 401);
      assert.equal(compared, 1);
      assert.equal((await signIn(uniqueEmail('nobody'), 'wrong-one')).status, 401);
      assert.equal(compared, 2);
    } finally {
      passwords.matches = real;
    }
  });

  // Passwords are kept in more than one way, and one way takes longer to
  // compare than another.
  test('a refusal waits for the same moment, whatever it took', async () => {
    const { email } = await createUser('Waits');
    for (const address of [email, uniqueEmail('nobody')]) {
      const from = Date.now();
      const res = await signIn(address, 'wrong-one');
      assert.equal(res.status, 401);
      assert.ok(Date.now() - from >= 690, `${Date.now() - from} ms`);
    }
  });
});

describe('a forgotten password', () => {
  test('is answered before anything is looked up', async () => {
    const { email } = await createUser('Asks');
    let open;
    const gate = new Promise((resolve) => (open = resolve));
    const real = MailedCode.updateOne;
    MailedCode.updateOne = async function (...args) {
      await gate;
      return real.apply(MailedCode, args);
    };
    try {
      const res = await fetch(`${baseUrl}/api/auth/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
        signal: AbortSignal.timeout(5000),
      });
      assert.equal(res.status, 200);
      assert.equal(mailsTo(email).length, 0, 'the work has not been done yet');
    } finally {
      open();
      MailedCode.updateOne = real;
    }
    await settled();
    assert.equal(mailsTo(email).length, 1);
  });

  test('a wrong code, an old one, none and no account are all answered the same', async () => {
    const wrong = await createUser('CodeWrong');
    await forgot(wrong.email);
    const code = codeFor(wrong.email);
    const old = await createUser('CodeOld');
    await forgot(old.email);
    await MailedCode.updateOne({ _id: idFor('reset', old.email) }, { expiresAt: new Date(Date.now() - 1000) });
    const none = await createUser('CodeNone');
    const nobody = uniqueEmail('nobody');
    await forgot(nobody);

    const answers = [
      await reset(wrong.email, code === '000000' ? '111111' : '000000'),
      await reset(old.email, codeFor(old.email)),
      await reset(none.email, '000000'),
      await reset(nobody, '000000'),
      await reset(uniqueEmail('never-asked'), '000000'),
    ];
    for (const { status, body } of answers) {
      assert.equal(status, 400);
      assert.deepEqual(body, answers[0].body);
    }
    assert.equal(answers[0].body.code, 'BAD_CODE');
    assert.equal(answers[0].body.triesLeft, undefined);
    assert.match(answers[0].body.error, /Kod.*\n\n.*code/s, 'in both languages, for an app that shows it as it is');
  });

  test('an address without an account is held to the same limits and mailed nothing', async () => {
    const nobody = uniqueEmail('nobody');
    await forgot(nobody);
    assert.equal(mailsTo(nobody).length, 0);
    const kept = await MailedCode.findById(idFor('reset', nobody)).lean();
    assert.equal(kept.codes, 1);
    assert.ok(!JSON.stringify(kept).includes(nobody), 'and is not written down');
  });

  test('a mail that cannot be sent is not told either, and does not use up a code', async () => {
    const { email } = await createUser('NoMail');
    const real = mailer.sendMail;
    mailer.sendMail = async () => {
      throw Object.assign(new Error(`550 no such mailbox ${email}`), { responseCode: 550 });
    };
    const said = [];
    const realError = console.error;
    console.error = (...args) => said.push(args.map(String).join(' '));
    try {
      const res = await forgot(email);
      assert.equal(res.status, 200);
      assert.deepEqual(res.body, { ok: true });
    } finally {
      mailer.sendMail = real;
      console.error = realError;
    }
    assert.match(said.join('\n'), /550/, 'it is in the log');
    assert.ok(!said.join('\n').includes(email), 'without the address');
    await forgot(email);
    assert.equal((await reset(email, codeFor(email))).status, 200, 'the next one may be asked for at once');
  });
});
