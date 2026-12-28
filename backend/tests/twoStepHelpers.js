// What the tests of the second step have in common.
const assert = require('node:assert/strict');
const OTPAuth = require('otpauth');
const { api, createUser } = require('./helpers');
const { outbox } = require('../src/utils/mailer');
const TwoStep = require('../src/models/TwoStep');

const PASSWORD = 'password123';
const NEW_PASSWORD = 'krastavac-na-lokvanju-7';

const post = (path, body, token) => api(`/api/auth/${path}`, { method: 'POST', body }, token);
const state = (token) => api('/api/auth/two-step', {}, token);
const login = (email, more = {}) => post('login', { format: 2, steps: 2, email, password: PASSWORD, device: 'Test phone', ...more });
const mailsTo = (email) => outbox.filter((m) => m.to === email);
const lastMail = (email) => mailsTo(email).at(-1);
const mailedCode = (email) => lastMail(email).text.match(/\b(\d{6})\b/)[1];

// What the app for codes would show, `steps` half-minutes from now.
const shows = (secret, steps = 0) =>
  new OTPAuth.TOTP({ secret: OTPAuth.Secret.fromBase32(secret) }).generate({ timestamp: Date.now() + steps * 30000 });
const wrongFor = (secret) => {
  const near = [-2, -1, 0, 1, 2].map((n) => shows(secret, n));
  return ['000000', '111111', '222222', '333333', '444444', '555555'].find((c) => !near.includes(c));
};
// As if half a minute had gone by, so that the code on show can be used again.
const later = (id) => TwoStep.updateOne({ _id: id }, { lastStep: 0 });

// An account with the second step on. Its `codes` are the ten to keep.
async function withTwoSteps(name) {
  const person = await createUser(name);
  const started = await post('two-step/start', { password: PASSWORD }, person.token);
  assert.equal(started.status, 200, JSON.stringify(started.body));
  const { secret } = started.body;
  const done = await post('two-step/confirm', { code: shows(secret) }, person.token);
  assert.equal(done.status, 200, JSON.stringify(done.body));
  await later(person.user.id);
  return { ...person, id: person.user.id, secret, codes: done.body.codes };
}

module.exports = { PASSWORD, NEW_PASSWORD, post, state, login, mailsTo, lastMail, mailedCode, shows, wrongFor, withTwoSteps };
