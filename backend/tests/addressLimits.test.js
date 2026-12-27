// The limits per internet address are off in every other test file.
process.env.LIMITS_IN_TESTS = 'on';

const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer, stopTestServer, api, createUser, removeLater, uniqueEmail } = require('./helpers');
const { LIMITS } = require('../src/middleware/limits');

before(startTestServer);
after(stopTestServer);

// What reaches the server on Render: the caller, written by Cloudflare, then
// Cloudflare's own machine, written by Render. Both ranges are for examples.
const CLOUDFLARE = '198.51.100.7';
let last = 0;
const someone = () => `203.0.113.${(last += 1)}`;
const from = (address, path, body, token) =>
  api(path, { method: 'POST', body, headers: { 'X-Forwarded-For': `${address}, ${CLOUDFLARE}` } }, token);

const wrongSignIn = (address, email = uniqueEmail('stranger')) =>
  from(address, '/api/auth/login', { format: 2, email, password: 'wrong-one' });

// Sends until it is told to wait. How many went through before that.
async function untilHeld(send, most = 60) {
  for (let i = 0; i < most; i++) {
    const res = await send(i);
    if (res.status === 429) return { through: i, held: res };
  }
  return { through: most, held: null };
}

describe('whose limit it is', () => {
  test('one address does not use up the limit of another that comes the same way', async () => {
    const [guesser, neighbour] = [someone(), someone()];
    const { held } = await untilHeld(() => wrongSignIn(guesser));
    assert.ok(held, 'guessing is stopped');
    assert.equal((await wrongSignIn(neighbour)).status, 401, 'somebody else is not');
  });

  test('writing an address of one\'s own into the request changes nothing', async () => {
    const guesser = someone();
    assert.ok((await untilHeld(() => wrongSignIn(guesser))).held);
    assert.equal((await wrongSignIn(`192.0.2.44, ${guesser}`)).status, 429);
  });

  // One home gets a whole range of the long addresses, and a phone moves
  // about in it by itself.
  test('the long addresses of one home count as one', async () => {
    const email = uniqueEmail('range');
    for (let i = 0; i < 5; i++) assert.equal((await wrongSignIn(`2001:db8:5:${i + 1}::${i + 1}`, email)).status, 401);
    assert.equal((await wrongSignIn('2001:db8:5:9::9', email)).status, 429);
    assert.equal((await wrongSignIn('2001:db8:6:900::1', email)).status, 401, 'another home');
  });
});

describe('each thing has its own', () => {
  const told = (held) => {
    assert.equal(held.body.code, 'SLOW_DOWN', 'in the form the app can say');
    assert.ok(held.body.retryAfter > 0 && held.body.retryAfter <= 60 * 60);
    assert.ok(held.body.error);
  };

  test('signing in: guessing at many accounts is stopped, and nothing else with it', async () => {
    const address = someone();
    const { through, held } = await untilHeld(() => wrongSignIn(address));
    assert.equal(through, LIMITS.login.max);
    told(held);
    const asked = await from(address, '/api/auth/forgot-password', { email: 'not an address' });
    assert.equal(asked.status, 400, 'a forgotten password can still be asked for');
  });

  test('signing in with the right password is not counted', async () => {
    const address = someone();
    const user = await createUser('RightOften');
    const body = { format: 2, email: user.email, password: 'password123' };
    for (let i = 0; i < LIMITS.login.max; i++) assert.equal((await from(address, '/api/auth/login', body)).status, 200);
    assert.equal((await wrongSignIn(address)).status, 401);
  });

  test('signing up', async () => {
    const address = someone();
    const signUp = () => {
      const email = uniqueEmail('many');
      removeLater(email);
      return from(address, '/api/auth/register', { format: 2, name: 'Many', email, password: 'password123' });
    };
    const { through, held } = await untilHeld(signUp);
    assert.equal(through, LIMITS.register.max);
    told(held);
    assert.equal((await from(someone(), '/api/auth/register', { format: 2, name: '' })).status, 400, 'elsewhere it goes on');
  });

  test('signing up with a code: asking for one, and guessing at one', async () => {
    const address = someone();
    const asking = await untilHeld(() => from(address, '/api/auth/register/start', { format: 2, email: 'not an address' }));
    assert.equal(asking.through, LIMITS.signUpCode.max);
    told(asking.held);
    const guess = () =>
      from(address, '/api/auth/register/finish', { format: 2, name: 'Guess', email: uniqueEmail('guess'), password: 'long enough for this', code: '000000' });
    const guessing = await untilHeld(guess);
    assert.equal(guessing.through, LIMITS.signUp.max);
    told(guessing.held);
    assert.equal((await from(address, '/api/auth/register', { format: 2, name: '' })).status, 400, 'counted apart from the old way');
  });

  test('asking for a code by email, whatever the answer was', async () => {
    const address = someone();
    const { through, held } = await untilHeld(() => from(address, '/api/auth/forgot-password', { email: 'not an address' }));
    assert.equal(through, LIMITS.forgot.max);
    told(held);
  });

  test('a new password with a code', async () => {
    const address = someone();
    const { through, held } = await untilHeld(() =>
      from(address, '/api/auth/reset-password', { format: 2, email: uniqueEmail('reset'), code: '000000', password: 'brand-new-one' })
    );
    assert.equal(through, LIMITS.reset.max);
    told(held);
  });

  test('changing the password', async () => {
    const address = someone();
    const { through, held } = await untilHeld(() => from(address, '/api/auth/change-password', {}, 'no-such-session'));
    assert.equal(through, LIMITS.password.max);
    told(held);
  });

  test('entering invite codes, also from many accounts', async () => {
    const address = someone();
    const guests = await Promise.all(Array.from({ length: 6 }, (_, i) => createUser(`Codes${i}`)));
    const { through, held } = await untilHeld((i) =>
      from(address, '/api/households/join', { code: `ZZZZZZZZ${10 + i}`, format: 2 }, guests[i % guests.length].token)
    );
    assert.equal(through, LIMITS.join.max);
    told(held);
    const elsewhere = await from(someone(), '/api/households/join', { code: 'ZZZZZZZZZZ', format: 2 }, guests[5].token);
    assert.equal(elsewhere.status, 404);
  });

  test('what the limits do not cover goes on as before', async () => {
    const address = someone();
    const user = await createUser('GoesOn');
    await untilHeld(() => wrongSignIn(address));
    const res = await api('/api/expenses', { headers: { 'X-Forwarded-For': `${address}, ${CLOUDFLARE}` } }, user.token);
    assert.equal(res.status, 200);
  });
});
