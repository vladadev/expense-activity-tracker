// The second step at sign-in. The rules are in utils/twoStep.js.
const express = require('express');
const requireAuth = require('../middleware/auth');
const User = require('../models/User');
const { finishSignIn, setForgotten } = require('../utils/accounts');
const { inBackground } = require('../utils/background');
const { checkNewPassword } = require('../utils/credentials');
const { verifyTicket } = require('../utils/jwt');
const { mailCode, redeem, BAD_CODE } = require('../utils/mailedCodes');
const { isConfigured } = require('../utils/mailer');
const { mail } = require('../utils/mails');
const { askPassword } = require('../utils/ownPassword');
const { keyFor, take, forgive, tooSoon } = require('../utils/slowDown');
const steps = require('../utils/twoStep');

const own = express.Router();
const signIn = express.Router();

const WRONG = { error: 'That code is not right. Wait for the next one and try again.', code: 'BAD_CODE' };
const START_AGAIN = { error: 'Sign in again from the beginning.', code: 'START_AGAIN' };
const NOT_ON = { error: 'Two-step sign-in is not on', code: 'NOT_ON' };
const NO_KEY = { error: 'Two-step sign-in is not set up on the server yet' };

const show = ({ codes, confirmedAt, offAt }) => ({ offered: true, on: true, since: confirmedAt, codesLeft: codes.length, offAt });

// Checks a code, with a pause after too many wrong ones: { left } or {} when it
// is right. Otherwise it has answered.
//
// Counted for the account and not for the place it comes from: whoever guesses
// here knows the password already, and six digits are few. `where` keeps the
// owner's own phone apart, so that guessing at the sign-in does not hold it up.
async function askCode(res, row, typed, where) {
  const key = keyFor('second', row._id, where);
  const wait = await take(key);
  if (wait > 0) return void tooSoon(res, wait);
  const right = await steps.check(row, typed);
  if (!right) return void res.status(400).json(WRONG);
  await forgive(key);
  return right;
}

const mine = (req) => User.findById(req.userId);

// GET /api/auth/two-step — whether it is on, how many codes are left, and
// whether somebody has asked for it to be turned off.
own.get('/', async (req, res) => {
  const row = await steps.stepOf(await mine(req));
  res.json(row ? show(row) : { offered: steps.isOffered(), on: false });
});

// POST /api/auth/two-step/start { password } — the secret for the app for codes,
// as text and as a link that opens it. Nothing is on yet.
own.post('/start', async (req, res) => {
  if (!steps.isOffered()) return res.status(503).json(NO_KEY);
  if (typeof req.body.password !== 'string') return res.status(400).json({ error: 'The password is required' });
  const user = await askPassword(req, res, req.body.password);
  if (!user) return;
  const started = !(await steps.stepOf(user)) && (await steps.begin(user));
  if (!started) return res.status(409).json({ error: 'Two-step sign-in is on already', code: 'ALREADY_ON' });
  res.json(started);
});

// POST /api/auth/two-step/confirm { code } — turns it on with the first code, and
// gives the ten to keep. They are never shown again.
own.post('/confirm', async (req, res) => {
  if (!steps.isOffered()) return res.status(503).json(NO_KEY);
  const user = await mine(req);
  const key = keyFor('second', req.userId, 'own');
  const wait = await take(key);
  if (wait > 0) return tooSoon(res, wait);
  const codes = await steps.confirm(user, req.body.code);
  if (!codes) return res.status(400).json(WRONG);
  await forgive(key);
  res.json({ codes });
});

// Both of these take the password and a code, from the app or one of the ten.
const withBoth = (then) => async (req, res) => {
  if (typeof req.body.password !== 'string') return res.status(400).json({ error: 'The password is required' });
  const user = await askPassword(req, res, req.body.password);
  if (!user) return;
  const row = await steps.stepOf(user);
  if (!row) return res.status(409).json(NOT_ON);
  if (await askCode(res, row, req.body.code, 'own')) res.json(await then(user));
};

own.post('/codes', withBoth(async (user) => ({ codes: await steps.replaceCodes(user) })));

own.post(
  '/off',
  withBoth(async (user) => {
    await steps.turnOff(user);
    return { ok: true };
  })
);

// POST /api/auth/two-step/keep — it was not me who asked for it to be turned off.
// Being signed in is enough: it only leaves things as they are.
own.post('/keep', async (req, res) => {
  await steps.keepOn(req.userId);
  res.json({ ok: true });
});

// Who the first step let through, and by which way in. Otherwise it has answered.
async function askTicket(req, res) {
  try {
    if (typeof req.body.ticket !== 'string') throw new Error('No ticket');
    const { sub, tv, way } = verifyTicket(req.body.ticket);
    const user = await User.findById(sub);
    // A new password since then: whatever was started before it is over.
    if (user && (user.tokenVersion || 0) === tv) return { user, way };
  } catch {
    // Made up, or older than a quarter of an hour.
  }
  res.status(400).json(START_AGAIN);
  return {};
}

// POST /api/auth/second-step { ticket, code, device, password } — finishes the
// sign-in. `password` is the new one, when the way in was a forgotten one: it
// is set only here, so that the mailbox alone cannot change it.
signIn.post('/', async (req, res) => {
  const { user, way } = await askTicket(req, res);
  if (!user) return;
  const forgotten = way === 'reset';
  if (forgotten) {
    if (typeof req.body.password !== 'string') return res.status(400).json({ error: 'The new password is required' });
    // Before the code, which is good only once.
    await checkNewPassword(req.body.password);
  }

  const row = await steps.stepOf(user);
  let used = {};
  if (row) {
    used = await askCode(res, row, req.body.code, 'sign-in');
    if (!used) return;
    // The phone or the codes have turned up.
    if (row.offAt) await steps.keepOn(user._id);
  }
  const { device, password } = req.body;
  res.json(forgotten ? await setForgotten(user, password, device) : await finishSignIn(user, device, { codesLeft: used.left }));
});

// POST /api/auth/second-step/lost { ticket } — neither the phone nor the codes:
// mails a code.
signIn.post('/lost', async (req, res) => {
  const { user } = await askTicket(req, res);
  if (!user) return;
  if (!isConfigured()) return res.status(503).json({ error: 'Email is not set up on the server yet' });
  res.json({ ok: true });
  inBackground('Mailing a code for a lost phone', () =>
    mailCode('lost', user.email, (code) => mail('lostCode', { to: user.email, lang: user.lang, name: user.name, code }))
  );
});

// POST /api/auth/second-step/lost/confirm { ticket, code } — { offAt }, when the
// second step will be off.
signIn.post('/lost/confirm', async (req, res) => {
  const { user } = await askTicket(req, res);
  if (!user) return;
  if (typeof req.body.code !== 'string') return res.status(400).json({ error: 'The code is required' });
  if (!(await redeem('lost', user.email, req.body.code.trim()))) return res.status(400).json(BAD_CODE);
  const offAt = (await steps.stepOf(user)) && (await steps.askOff(user));
  // Turned off in the meantime: the password is enough.
  if (!offAt) return res.status(409).json(NOT_ON);
  res.json({ offAt });
});

module.exports = { own: [requireAuth, own], signIn };
