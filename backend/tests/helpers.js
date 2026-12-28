process.env.NODE_ENV = 'test';
require('dotenv').config();
// Any key will do here: what is sealed with it is gone when the tests are.
process.env.TWO_STEP_KEY ||= 'a-key-only-for-the-tests-0123456789';

const mongoose = require('mongoose');
const { resolveUri } = require('../src/config/db');

let server;
let baseUrl;
const createdEmails = [];

// Fails fast with an actionable message instead of letting the suite die on
// an opaque "secretOrPrivateKey must have a value" at the first signup.
function assertRequiredEnv() {
  if (!process.env.JWT_SECRET) {
    throw new Error(
      'JWT_SECRET is not set. Locally it comes from backend/.env; in CI add it under ' +
        'repo Settings > Secrets and variables > Actions.'
    );
  }
}

// Hard stop: these tests delete data, so they must never reach production.
// Checked before anything connects, not as a courtesy warning afterwards.
function assertSafeDatabase() {
  const uri = resolveUri();
  if (!uri) {
    throw new Error(
      'No database URI resolved. Locally that means backend/.env is missing; ' +
        'in CI it means the MONGODB_URI secret is not set.'
    );
  }
  const dbName = (uri.replace(/\/\/[^@]+@/, '//').split('/')[3] || '').split('?')[0];
  if (!dbName.endsWith('-dev') && !dbName.endsWith('-test')) {
    throw new Error(
      `REFUSING TO RUN: tests would write to "${dbName}", which is not a -dev/-test database.`
    );
  }
  return dbName;
}

async function startTestServer() {
  assertRequiredEnv();
  const dbName = assertSafeDatabase();
  await mongoose.connect(resolveUri());

  const app = require('../src/app');
  await new Promise((resolve) => {
    // Port 0 lets the OS pick a free one, so parallel runs never collide.
    server = app.listen(0, resolve);
  });
  baseUrl = `http://localhost:${server.address().port}`;
  return { dbName, baseUrl };
}

const { cancelPendingListActivity } = require('../src/utils/actionPush');
const { settled } = require('../src/utils/background');
const { makeAccount, signedIn } = require('../src/utils/accounts');
const { outbox } = require('../src/utils/mailer');

async function stopTestServer() {
  cancelPendingListActivity();
  await settled();
  await cleanupTestData();
  if (server) await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
}

// Minimal fetch wrapper: returns status and parsed body instead of throwing,
// so tests can assert on error responses as easily as successful ones.
async function api(path, options = {}, token) {
  const res = await fetch(baseUrl + path, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {}),
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  let body = null;
  try {
    body = await res.json();
  } catch {
    // Some endpoints legitimately return no body.
  }
  // Mail goes out after the answer. The tests read it right after the call.
  await settled();
  return { status: res.status, body };
}

let counter = 0;
// Unique per run AND per call, so a re-run never collides with leftovers,
// nor two runs at the same time with each other.
function uniqueEmail(prefix = 'test') {
  counter += 1;
  return `${prefix}-${Date.now()}-${process.pid}-${counter}@test.invalid`;
}

// A throwaway account, remembered for teardown. Made as the last step of signing
// up makes it, without the form and the mailed code: those are tested in
// signUpByMail.test.js. Its password is shorter than a new one may be, as the
// ones from before that rule are.
async function createUser(name = 'Tester', email = uniqueEmail(name.toLowerCase())) {
  createdEmails.push(email);
  const user = await makeAccount({ name, email, password: 'password123' });
  if (!user) throw new Error(`Could not create test user ${email}`);
  // As it arrives at the app.
  const { token, user: shown } = JSON.parse(JSON.stringify(await signedIn(user)));
  return { token, user: shown, email };
}

// Signing up the way the app does it: the form, then the code from the mail.
// The answer to the last step, or to the form when that was refused.
async function signUp(form) {
  const body = { format: 2, ...form };
  const asked = await api('/api/auth/register/start', { method: 'POST', body });
  if (asked.status !== 200) return asked;
  const to = form.email.trim().toLowerCase();
  const code = outbox.filter((m) => m.to === to).at(-1).text.match(/\b(\d{6})\b/)?.[1];
  return api('/api/auth/register/finish', { method: 'POST', body: { ...body, code } });
}

// Takes `guest` all the way into a household of `host`'s: a code, the request,
// and the approval. The household, as the host sees it afterwards.
async function bring(hostToken, guestToken, household) {
  const headers = household ? { 'X-Household-Id': String(household) } : {};
  const must = (res, status, what) => {
    if (res.status !== status) throw new Error(`${what}: ${res.status} ${JSON.stringify(res.body)}`);
    return res.body;
  };
  const invite = must(await api('/api/households/invite', { method: 'POST', headers, body: { format: 2 } }, hostToken), 200, 'invite');
  const asked = must(await api('/api/households/join', { method: 'POST', body: { code: invite.inviteCode, format: 2 } }, guestToken), 202, 'join');
  const done = must(await api(`/api/households/requests/${asked.request.id}/approve`, { method: 'POST', headers }, hostToken), 200, 'approve');
  return done.household;
}

// Removes every account these tests made, plus everything in their households.
async function cleanupTestData() {
  if (createdEmails.length === 0) return;
  const db = mongoose.connection.db;
  if (!db) return;

  const users = await db.collection('users').find({ email: { $in: createdEmails } }).toArray();
  const userIds = users.map((u) => u._id);

  // Households come from memberships, not from the user document. That field
  // only ever holds the first one, so relying on it would leave every
  // household a test created or joined behind in the database.
  const memberships = await db
    .collection('memberships')
    .find({ user: { $in: userIds } })
    .toArray();
  const householdIds = [
    ...new Set([...users.map((u) => u.household), ...memberships.map((m) => m.household)].filter(Boolean)),
  ];

  const scoped = ['expenses', 'events', 'incomes', 'savings', 'categories', 'wishlistitems', 'auditlogs', 'sentwrites', 'joinrequests'];
  for (const name of scoped) {
    await db.collection(name).deleteMany({ household: { $in: householdIds } });
  }
  await db.collection('memberships').deleteMany({ household: { $in: householdIds } });
  await db.collection('memberships').deleteMany({ user: { $in: userIds } });
  await db.collection('joinrequests').deleteMany({ user: { $in: userIds } });
  await db.collection('sessions').deleteMany({ user: { $in: userIds } });
  await db.collection('twosteps').deleteMany({ _id: { $in: userIds } });
  await db.collection('households').deleteMany({ _id: { $in: householdIds } });
  await db.collection('users').deleteMany({ email: { $in: createdEmails } });
  createdEmails.length = 0;
}

// For an account a test registers itself, so that teardown finds it too.
function removeLater(email) {
  createdEmails.push(email);
}

module.exports = { bring, removeLater, startTestServer, stopTestServer, api, createUser, signUp, cleanupTestData, uniqueEmail };
