const { test, describe } = require('node:test');
const assert = require('node:assert/strict');

process.env.TWO_STEP_KEY = 'a-key-only-for-this-test-0123456789';
const box = require('../src/utils/secretBox');

describe('what is kept sealed in the database', () => {
  test('comes back as it was, for the one it was sealed for', () => {
    const sealed = box.seal('JBSWY3DPEHPK3PXP', 'person-1');
    assert.equal(box.open(sealed, 'person-1'), 'JBSWY3DPEHPK3PXP');
    assert.ok(!sealed.includes('JBSWY3DPEHPK3PXP'));
  });

  test('looks different every time', () => {
    assert.notEqual(box.seal('same', 'person-1'), box.seal('same', 'person-1'));
  });

  test('cannot be moved to somebody else, changed, or opened with another key', () => {
    const sealed = box.seal('secret', 'person-1');
    assert.throws(() => box.open(sealed, 'person-2'));
    const at = sealed.length - 2;
    const changed = sealed.slice(0, at) + (sealed[at] === 'A' ? 'B' : 'A') + sealed.slice(at + 1);
    assert.throws(() => box.open(changed, 'person-1'));

    const before = process.env.TWO_STEP_KEY;
    process.env.TWO_STEP_KEY = 'another-key-only-for-this-test-0123';
    assert.throws(() => box.open(sealed, 'person-1'));
    process.env.TWO_STEP_KEY = before;
  });

  test('a missing key means not offered, and a short one stops the server', () => {
    const before = process.env.TWO_STEP_KEY;
    delete process.env.TWO_STEP_KEY;
    assert.equal(box.hasKey(), false);
    assert.doesNotThrow(box.assertKey);
    process.env.TWO_STEP_KEY = 'too short';
    assert.throws(box.assertKey, /TWO_STEP_KEY/);
    process.env.TWO_STEP_KEY = before;
    assert.equal(box.hasKey(), true);
    assert.doesNotThrow(box.assertKey);
  });
});
