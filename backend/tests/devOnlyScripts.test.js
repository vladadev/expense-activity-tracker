const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { scripts } = require('../package.json');

// Nothing listens on this address, so whatever a script does wrong here, it
// does to no database. It is given explicitly: dotenv does not replace a
// variable that is already set, so the real address in .env is never read.
const NOWHERE = 'mongodb://127.0.0.1:1/expense-tracker?serverSelectionTimeoutMS=300';

function run(script, env) {
  const { NODE_ENV, MONGODB_URI_DEV, ...rest } = process.env;
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(__dirname, '../src/utils', script)], {
      env: { ...rest, MONGODB_URI: NOWHERE, MONGODB_URI_DEV: '', ...env },
    });
    let out = '';
    child.stdout.on('data', (c) => { out += c; });
    child.stderr.on('data', (c) => { out += c; });
    child.on('close', (code) => resolve({ code, out }));
  });
}

for (const script of ['resetTransactionData.js', 'migrateToHouseholds.js', 'seedCategories.js']) {
  test(`${script} refuses the real database before connecting to it`, async () => {
    const { code, out } = await run(script, {});
    assert.equal(code, 1);
    assert.match(out, /REFUSED: .*"expense-tracker"/);
  });

  test(`${script} refuses it also when only the environment says development`, async () => {
    const { code, out } = await run(script, { NODE_ENV: 'development', MONGODB_URI_DEV: NOWHERE });
    assert.equal(code, 1);
    assert.match(out, /REFUSED: .*"expense-tracker"/);
  });

  test(`${script} goes on to connect to a development database`, async () => {
    const { out } = await run(script, { NODE_ENV: 'development' });
    assert.doesNotMatch(out, /REFUSED: /);
    assert.match(out, /ECONNREFUSED|ServerSelection/);
  });
}

test('the npm commands for them aim at the development database', () => {
  for (const name of ['reset:data', 'migrate:households', 'seed:categories']) {
    assert.match(scripts[name], /NODE_ENV=development/, name);
  }
});
