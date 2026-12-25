// The limits per internet address are off in every other test file.
process.env.LIMITS_IN_TESTS = 'on';

const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer, stopTestServer, api, createUser, uniqueEmail } = require('./helpers');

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
  from(address, '/api/auth/login', { email, password: 'wrong-one' });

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
