const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer, stopTestServer, createUser } = require('./helpers');
const TwoStep = require('../src/models/TwoStep');
const { PASSWORD, post, state, login, lastMail, shows, wrongFor, withTwoSteps } = require('./twoStepHelpers');

before(startTestServer);
after(stopTestServer);

describe('turning the second step on', () => {
  test('is off until somebody turns it on', async () => {
    const { token } = await createUser('OffAtFirst');
    const res = await state(token);
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { offered: true, on: false });
  });

  test('takes the password, then the first code, and gives ten codes to keep', async () => {
    const { token, email, user } = await createUser('TurnOn');
    assert.equal((await post('two-step/start', { password: 'not-it-at-all' }, token)).status, 401);

    const started = await post('two-step/start', { password: PASSWORD }, token);
    assert.equal(started.status, 200);
    const { secret, link } = started.body;
    assert.match(secret, /^[A-Z2-7]{32}$/);
    assert.match(link, /^otpauth:\/\/totp\/Pond%20Keep/);
    assert.ok(link.includes(`secret=${secret}`));
    assert.equal((await state(token)).body.on, false, 'nothing is on before the first code');

    const wrong = await post('two-step/confirm', { code: wrongFor(secret) }, token);
    assert.equal(wrong.status, 400);
    assert.equal(wrong.body.code, 'BAD_CODE');

    const done = await post('two-step/confirm', { code: shows(secret) }, token);
    assert.equal(done.status, 200);
    assert.equal(new Set(done.body.codes).size, 10);
    for (const code of done.body.codes) assert.match(code, /^[A-Z2-9]{5}-[A-Z2-9]{5}$/);

    const now = (await state(token)).body;
    assert.equal(now.on, true);
    assert.equal(now.codesLeft, 10);
    assert.equal(now.offAt, null);
    assert.match(lastMail(email).subject, /dva koraka/i);
    assert.ok(!lastMail(email).text.includes(secret));

    const row = JSON.stringify(await TwoStep.findById(user.id).lean());
    assert.ok(!row.includes(secret), 'the secret is not readable in the database');
    for (const code of done.body.codes) assert.ok(!row.includes(code) && !row.includes(code.replace('-', '')));
  });

  test('an account that is not signed in cannot ask, and one that has it cannot start again', async () => {
    assert.equal((await state()).status, 401);
    assert.equal((await post('two-step/start', { password: PASSWORD })).status, 401);
    const { token, codes, email, secret } = await withTwoSteps('Again');
    assert.equal((await post('two-step/start', { password: PASSWORD }, token)).status, 409);
    assert.equal((await login(email)).body.next, 'code');
    assert.equal(codes.length, 10);
    assert.ok(secret);
  });

  test('confirming without having started is refused', async () => {
    const { token } = await createUser('NoStart');
    assert.equal((await post('two-step/confirm', { code: '123456' }, token)).status, 400);
  });

  test('without a key on the server it is not offered', async () => {
    const { token } = await createUser('NoKey');
    const key = process.env.TWO_STEP_KEY;
    delete process.env.TWO_STEP_KEY;
    try {
      assert.deepEqual((await state(token)).body, { offered: false, on: false });
      assert.equal((await post('two-step/start', { password: PASSWORD }, token)).status, 503);
    } finally {
      process.env.TWO_STEP_KEY = key;
    }
  });
});

describe('new codes, and turning it off', () => {
  test('both take the password and a code', async () => {
    for (const path of ['two-step/codes', 'two-step/off']) {
      const { token, secret } = await withTwoSteps('Both');
      assert.equal((await post(path, { password: 'not-it-at-all', code: shows(secret) }, token)).status, 401);
      assert.equal((await post(path, { password: PASSWORD, code: wrongFor(secret) }, token)).status, 400);
      assert.equal((await state(token)).body.on, true);
      assert.equal((await post(path, { password: PASSWORD, code: shows(secret) }, token)).status, 200);
    }
  });

  test('new codes replace the old ones', async () => {
    const { token, email, secret, codes } = await withTwoSteps('NewCodes');
    const fresh = (await post('two-step/codes', { password: PASSWORD, code: shows(secret) }, token)).body.codes;
    assert.equal(fresh.length, 10);
    const { ticket } = (await login(email)).body;
    assert.equal((await post('second-step', { ticket, code: codes[0] })).status, 400);
    assert.equal((await post('second-step', { ticket, code: fresh[0] })).status, 200);
  });

  test('off means the password is enough again, and a mail says so', async () => {
    const { token, email, codes, id } = await withTwoSteps('TurnOff');
    assert.equal((await post('two-step/off', { password: PASSWORD, code: codes[0] }, token)).status, 200);
    assert.match(lastMail(email).subject, /isključena/i);
    assert.equal(await TwoStep.countDocuments({ _id: id }), 0);
    assert.ok((await login(email)).body.token);
  });
});
