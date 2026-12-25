const { test } = require('node:test');
const assert = require('node:assert/strict');
const { describeHops, hopCheck } = require('../src/utils/hopCheck');

const headers = { 'x-forwarded-for': '203.0.113.9, 198.51.100.7, 10.0.0.3', 'cf-connecting-ip': '198.51.100.7' };

test('says which address of the chain is taken for the caller', () => {
  assert.equal(describeHops(headers, '10.0.0.3'), 'chain of 3, req.ip is 3 of 3, cf-connecting-ip is 2 of 3');
  assert.equal(describeHops({ 'x-forwarded-for': '203.0.113.9' }, '203.0.113.9'), 'chain of 1, req.ip is 1 of 1, cf-connecting-ip is absent');
  assert.equal(describeHops({}, '::1'), 'chain of 0, req.ip is not in it, cf-connecting-ip is absent');
});

test('never writes an address down, and stops after a few requests', () => {
  const lines = [];
  const check = hopCheck((line) => lines.push(line), 3);
  let passed = 0;
  for (let i = 0; i < 10; i++) check({ headers, ip: '10.0.0.3' }, {}, () => (passed += 1));
  assert.equal(passed, 10, 'every request goes on');
  assert.equal(lines.length, 3);
  for (const address of ['203.0.113.9', '198.51.100.7', '10.0.0.3']) assert.ok(!lines.join().includes(address));
});
