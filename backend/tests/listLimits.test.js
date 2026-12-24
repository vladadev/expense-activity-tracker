const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { startTestServer, stopTestServer, api, createUser } = require('./helpers');
const AuditLog = require('../src/models/AuditLog');

let me;

// More entries than either list ever returns, made by somebody else, since
// the notifications leave out a person's own.
before(async () => {
  await startTestServer();
  me = await createUser('Limits');
  await AuditLog.insertMany(
    Array.from({ length: 505 }, () => ({
      household: me.user.household,
      user: new mongoose.Types.ObjectId(),
      userName: 'Somebody',
      action: 'create',
      entityType: 'expense',
    }))
  );
});
after(stopTestServer);

for (const { path, key, max } of [
  { path: '/api/audit-log', key: 'logs', max: 500 },
  { path: '/api/notifications', key: 'notifications', max: 200 },
]) {
  const count = async (query) => {
    const res = await api(path + query, {}, me.token);
    assert.equal(res.status, 200);
    return res.body[key].length;
  };

  test(`${path} never returns more than ${max}`, async () => {
    assert.equal(await count('?limit=9999'), max);
    assert.ok((await count('?limit=-505')) <= max, 'a negative number does not get round it');
  });

  test(`${path} returns as many as asked for, and 100 when nothing is`, async () => {
    assert.equal(await count('?limit=2'), 2);
    assert.equal(await count(''), 100);
  });
}
