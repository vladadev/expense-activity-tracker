const { test, describe, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const authCache = require('../src/utils/authCache');

// The memory behind requireAuth. No database here: these are the rules that
// decide whether a remembered answer may be handed out, and they are easier
// to break than to see broken.

beforeEach(() => authCache.forgetAll());

describe('remembering who may act where', () => {
  test('a second request is answered without asking again', async () => {
    let asked = 0;
    const load = async () => {
      asked += 1;
      return { name: 'A' };
    };
    await authCache.remember('user:1', load);
    const again = await authCache.remember('user:1', load);
    assert.deepEqual(again, { name: 'A' });
    assert.equal(asked, 1);
  });

  test('any write forgets everything', async () => {
    let asked = 0;
    const load = async () => ++asked;
    await authCache.remember('user:1', load);
    authCache.forgetAll();
    assert.equal(await authCache.remember('user:1', load), 2);
  });

  // The race the generation counter exists for: the lookup reads "member",
  // the membership is ended while it is on its way back, and the stale "yes"
  // must not be kept for the next minute.
  test('an answer that was on its way during a write is not kept', async () => {
    let release;
    const slow = authCache.remember('member:1:h', () => new Promise((resolve) => (release = resolve)));
    authCache.forgetAll();
    release('h');
    assert.equal(await slow, 'h', 'the request that asked still gets its answer');

    let asked = 0;
    await authCache.remember('member:1:h', async () => {
      asked += 1;
      return null;
    });
    assert.equal(asked, 1, 'the next request asks the database again');
  });

  test('"not a member" is asked again every time', async () => {
    let asked = 0;
    const load = async () => {
      asked += 1;
      return null;
    };
    await authCache.remember('member:1:x', load);
    await authCache.remember('member:1:x', load);
    assert.equal(asked, 2);
  });

  test('"no household at all" is kept when asked to', async () => {
    let asked = 0;
    const load = async () => {
      asked += 1;
      return null;
    };
    await authCache.remember('default:1', load, { keepEmpty: true });
    assert.equal(await authCache.remember('default:1', load, { keepEmpty: true }), null);
    assert.equal(asked, 1);
  });

  describe('after a minute', () => {
    const realNow = Date.now;
    let now;
    beforeEach(() => {
      now = realNow();
      Date.now = () => now;
    });
    afterEach(() => {
      Date.now = realNow;
    });

    test('the answer is asked for again', async () => {
      let asked = 0;
      const load = async () => ++asked;
      await authCache.remember('user:1', load);
      now += authCache.TTL_MS - 1;
      assert.equal(await authCache.remember('user:1', load), 1);
      now += 2;
      assert.equal(await authCache.remember('user:1', load), 2);
    });
  });
});
