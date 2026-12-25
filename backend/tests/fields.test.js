const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { read, amount, price, text, link, moneyDay, planDay, time, flag, id, ids, Invalid } = require('../src/utils/fields');

const refused = (rule, value, why, field = 'x') => {
  assert.throws(
    () => read({ [field]: value }, { [field]: rule }),
    (err) => {
      assert.ok(err instanceof Invalid, `${JSON.stringify(value)}: ${err}`);
      assert.equal(err.status, 400);
      assert.equal(err.body.code, 'INVALID');
      assert.equal(err.body.field, field);
      assert.equal(err.body.why, why, JSON.stringify(value));
      assert.ok(err.body.error);
      return true;
    }
  );
};
const taken = (rule, value) => read({ x: value }, { x: rule }).x;
const infinite = JSON.parse('1e400');

describe('an amount', () => {
  test('as people enter it', () => {
    for (const v of [0.01, 1, 1569.57, 0.29, 1234567.89, 9999999999.99]) assert.equal(taken(amount, v), v);
  });

  test('is a number above zero, that can be added up', () => {
    for (const v of [0, -1, infinite, -infinite, 1.234, 0.001]) refused(amount, v, v === infinite ? 'large' : 'amount');
    for (const v of [1e10, 1e300]) refused(amount, v, 'large');
    for (const v of ['12', '', true, [5], { $gt: 0 }]) refused(amount, v, 'form');
  });

  test('a price may also be nothing', () => {
    assert.equal(taken(price, 0), 0);
    assert.equal(taken(price, null), null);
    refused(price, -1, 'amount');
    refused(price, infinite, 'large');
  });
});

describe('text', () => {
  test('up to its length, as it was written', () => {
    assert.equal(taken(text(5), 'šđčćž'), 'šđčćž');
    assert.equal(taken(text(5), ''), '');
    assert.equal(taken(text(20), 'two\nlines '), 'two\nlines ');
  });

  test('longer says how long it may be', () => {
    refused(text(5), 'sixsix', 'long');
    try {
      read({ title: 'sixsix' }, { title: text(5) });
    } catch (err) {
      assert.equal(err.body.max, 5);
      assert.match(err.body.error, /5/);
    }
  });

  test('something else is not turned into text', () => {
    for (const v of [5, true, ['a'], { $ne: null }]) refused(text(50), v, 'form');
  });
});

describe('a link', () => {
  test('to a page, with or without the beginning', () => {
    for (const v of ['', 'https://temu.com/a?b=c#d', 'HTTP://x.rs', 'www.gigatron.rs/tv', 'temu.com', 'shop.rs:8080/x']) {
      assert.equal(taken(link, v), v);
    }
    assert.equal(taken(link, '  https://x.rs '), 'https://x.rs');
  });

  test('nothing that is not a page', () => {
    for (const v of ['javascript:alert(1)', 'JavaScript:x', 'intent://x#Intent;end', 'file:///sdcard/x', 'data:text/html,x', 'tel:123', 'see https://x.rs']) {
      refused(link, v, 'link');
    }
    refused(link, `https://x.rs/${'a'.repeat(2000)}`, 'long');
    refused(link, 5, 'form');
  });
});

describe('a day', () => {
  test('as the app sends it, alone or with the time', () => {
    assert.equal(taken(moneyDay, '2026-12-25').toISOString(), '2026-12-25T00:00:00.000Z');
    assert.equal(taken(moneyDay, '2026-12-25T14:30:00.000Z').toISOString(), '2026-12-25T14:30:00.000Z');
    assert.equal(taken(moneyDay, '2028-02-29').getUTCDate(), 29);
    // Midnight of 1 January 2000 in Belgrade is still 1999 in Greenwich.
    assert.ok(taken(moneyDay, '1999-12-31T23:00:00.000Z'));
    assert.ok(taken(planDay, '1950-05-01'), 'a birthday');
  });

  test('left empty is no day', () => {
    assert.equal(taken(moneyDay, null), null);
    assert.equal(taken(moneyDay, ''), null);
  });

  test('that does not exist, or is out of reach', () => {
    for (const v of ['2026-02-31', '2026-13-01', '2027-02-29', 'soon', '1995-01-01', '2101-01-02', '+200000-01-01T00:00:00.000Z', '2026-12-25T99:00:00Z']) {
      refused(moneyDay, v, 'date');
    }
    refused(planDay, '1899-12-01', 'date');
    for (const v of [5, true, ['2026-12-25'], { $gte: 1 }]) refused(moneyDay, v, 'form');
  });
});

test('a time of day, or none', () => {
  assert.equal(taken(time, '09:05'), '09:05');
  assert.equal(taken(time, null), null);
  assert.equal(taken(time, ''), null);
  for (const v of ['24:00', '9:5', 'noon']) refused(time, v, 'form');
  refused(time, 900, 'form');
});

test('yes or no', () => {
  assert.equal(taken(flag, false), false);
  assert.equal(taken(flag, null), null);
  for (const v of ['false', 0, 1, {}]) refused(flag, v, 'form');
});

test('ids', () => {
  const good = '6b2dd36b02249399dc4ad116';
  assert.equal(taken(id, good), good);
  assert.equal(taken(id, null), null);
  // Twelve characters are an id to the database library, and to nobody else.
  for (const v of ['temp-1', 'temp-1234567', '', 5, { $ne: null }, [good]]) refused(id, v, 'form');
  assert.deepEqual(taken(ids, [good]), [good]);
  for (const v of [[], undefined, null, good, [good, 'temp-3'], Array(1001).fill(good)]) refused(ids, v, 'form');
});

test('what was not sent stays out, and what nobody asked for is left out', () => {
  assert.deepEqual(read({ title: 'a', extra: { $ne: 1 } }, { title: text(9), notes: text(9) }), { title: 'a' });
  assert.deepEqual(read(undefined, { title: text(9) }), {});
  assert.deepEqual(read(JSON.parse('{"__proto__": {"title": "x"}}'), { title: text(9) }), {});
});
