const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { startTestServer, stopTestServer, api, createUser } = require('./helpers');
const { forgetAll } = require('../src/utils/authCache');

before(startTestServer);
after(stopTestServer);

// Answers each question as it is asked, like somebody at the keyboard.
function runScript(email, password) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(__dirname, '../src/utils/changePassword.js'), email], { env: process.env });
    let out = '';
    let answered = 0;
    const listen = (chunk) => {
      out += chunk;
      const asked = (out.match(/New password: |Repeat it: /g) || []).length;
      for (; answered < asked; answered += 1) child.stdin.write(`${password}\n`);
    };
    child.stdout.on('data', listen);
    child.stderr.on('data', listen);
    child.on('close', (code) => resolve({ code, out }));
  });
}

test('the password script signs every phone out, and says so', async () => {
  const { token, email } = await createUser('Script');
  const { code, out } = await runScript(email, 'from-the-script');
  assert.equal(code, 0, out);
  assert.doesNotMatch(out, /stay signed in/);
  assert.match(out, /signed out/);

  // The script is another process, so this server's one-minute memory does
  // not hear of it. That minute is not what is tested here.
  forgetAll();
  const me = await api('/api/auth/me', {}, token);
  assert.equal(me.status, 401);
  assert.equal(me.body.code, 'password-changed');
  assert.equal((await api('/api/auth/login', { method: 'POST', body: { format: 2, email, password: 'from-the-script' } })).status, 200);
});

test('the script holds to the same length as the app', async () => {
  const { email } = await createUser('ScriptLong');
  const { code, out } = await runScript(email, 'x'.repeat(129));
  assert.equal(code, 1);
  assert.match(out, /at most 128/);
});
