const express = require('express');
const bcrypt = require('bcryptjs');
const { sendMail, isConfigured } = require('../utils/mailer');
const { issueCode, withdrawCode, tryCode, finishReset } = require('../utils/passwordReset');
const User = require('../models/User');
const { signToken } = require('../utils/jwt');
const requireAuth = require('../middleware/auth');
const { logAction } = require('../utils/audit');
const { createHouseholdFor, membersOf, signInHousehold } = require('../utils/household');
const { cleanName, MAX_NAME } = require('../utils/names');
const { cleanEmail, passwordProblem } = require('../utils/credentials');
const { isPushToken } = require('../utils/pushToken');
const { keyFor, placeOf, take, forgive, tooSoon } = require('../utils/slowDown');

const router = express.Router();

// POST /api/auth/register — creates the account AND its own household, so a
// new user can start tracking immediately and invite a partner later.
router.post('/register', async (req, res) => {
  const { name, password } = req.body;
  if (typeof name !== 'string' || typeof req.body.email !== 'string' || typeof password !== 'string') {
    return res.status(400).json({ error: 'Name, email, and password are required' });
  }
  if (!name.trim()) return res.status(400).json({ error: 'Name is required' });
  const accountName = cleanName(name);
  if (!accountName) return res.status(400).json({ error: `Enter a name of up to ${MAX_NAME} ordinary characters` });
  const email = cleanEmail(req.body.email);
  if (!email) return res.status(400).json({ error: 'Enter a valid email address' });
  const weak = passwordProblem(password);
  if (weak) return res.status(400).json({ error: weak });

  const existing = await User.findOne({ email });
  if (existing) return res.status(409).json({ error: 'An account with this email already exists' });

  const passwordHash = await bcrypt.hash(password, 10);
  const user = await User.create({ name: accountName, email, passwordHash });
  const household = await createHouseholdFor(user);

  const token = signToken(user);
  logAction({
    userId: user._id,
    userName: user.name,
    householdId: household._id,
    action: 'create',
    entityType: 'auth',
  });

  res.status(201).json({
    token,
    user: { id: user._id, name: user.name, email: user.email, household: household._id },
  });
});

router.post('/login', async (req, res) => {
  const { email, password } = req.body;
  // Type check, not just truthiness: a JSON body can smuggle an object like
  // {"$ne": null} here, which Mongo would happily treat as a query operator.
  if (typeof email !== 'string' || typeof password !== 'string' || !email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  const address = cleanEmail(email);
  if (!address) return res.status(401).json({ error: 'Invalid email or password' });

  // Counted for this account from this place, so that somebody guessing from
  // elsewhere does not keep its owner waiting. Before looking the account up,
  // and the same when there is none: a pause must not say that it exists.
  const key = keyFor('login', address, placeOf(req));
  const wait = await take(key);
  if (wait > 0) return tooSoon(res, wait);

  const user = await User.findOne({ email: address });
  if (!user) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }

  const valid = await bcrypt.compare(password, user.passwordHash);
  if (!valid) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }
  await forgive(key);

  const token = signToken(user);
  logAction({
    userId: user._id,
    userName: user.name,
    householdId: await signInHousehold(user),
    action: 'login',
    entityType: 'auth',
  });
  res.json({
    token,
    user: { id: user._id, name: user.name, email: user.email, household: user.household },
  });
});

// A forgotten password, in two calls. The code is mailed rather than a link,
// because a link would have to open the app, and a code can be typed into the
// screen that asked for it. The limits live in utils/passwordReset.js.

const RESET_MAIL = {
  sr: (name, code) => ({
    subject: 'Kod za novu lozinku',
    text:
      `Zdravo ${name},\n\n` +
      `Tvoj kod za novu lozinku je: ${code}\n\n` +
      'Važi 15 minuta. Unesi ga u aplikaciju, na ekranu gde si zatražio novu lozinku.\n\n' +
      'Ako nisi ti tražio novu lozinku, samo ignoriši ovaj mejl. Tvoja lozinka se ne menja.',
  }),
  en: (name, code) => ({
    subject: 'Your code for a new password',
    text:
      `Hi ${name},\n\n` +
      `Your code for a new password is: ${code}\n\n` +
      'It is good for 15 minutes. Type it into the app, on the screen where you asked for it.\n\n' +
      'If you did not ask for a new password, ignore this email. Your password stays as it is.',
  }),
};

// POST /api/auth/forgot-password { email, lang } — always answers the same,
// whether or not the account exists, so the form cannot be used to find out
// who has one.
router.post('/forgot-password', async (req, res) => {
  const { lang } = req.body;
  const email = cleanEmail(req.body.email);
  if (!email) return res.status(400).json({ error: 'Enter a valid email address' });
  if (!isConfigured()) {
    return res.status(503).json({ error: 'Email is not set up on the server yet' });
  }

  const issued = await issueCode(email);
  if (issued) {
    const { user, code } = issued;
    const mail = (lang === 'en' ? RESET_MAIL.en : RESET_MAIL.sr)(user.name, code);
    try {
      await sendMail({ to: user.email, ...mail });
    } catch (err) {
      await withdrawCode(user, code);
      return res.status(502).json({ error: 'Could not send the email. Try again.' });
    }
  }
  res.json({ ok: true });
});

// POST /api/auth/reset-password { email, code, password } — sets the new
// password and signs in, so the person lands in the app rather than back on
// the login form typing what they have just chosen.
router.post('/reset-password', async (req, res) => {
  const { code, password } = req.body;
  if (typeof req.body.email !== 'string' || typeof code !== 'string' || typeof password !== 'string') {
    return res.status(400).json({ error: 'Email, code and new password are required' });
  }
  const email = cleanEmail(req.body.email);
  if (!email) return res.status(400).json({ error: 'Enter a valid email address' });
  const weak = passwordProblem(password);
  if (weak) return res.status(400).json({ error: weak });

  const expired = { error: 'The code has expired. Ask for a new one.', code: 'expired' };
  const guess = await tryCode(email, code.trim());
  if (!guess.user) {
    if (guess.triesLeft > 0) {
      return res.status(400).json({ error: 'That code is not right.', code: 'wrong', triesLeft: guess.triesLeft });
    }
    return res.status(400).json({ ...expired, triesLeft: guess.triesLeft });
  }

  const user = await finishReset(guess.user, await bcrypt.hash(password, 10));
  if (!user) return res.status(400).json(expired);

  logAction({
    userId: user._id,
    userName: user.name,
    householdId: await signInHousehold(user),
    action: 'update',
    entityType: 'auth',
    details: { change: 'password-reset' },
  });

  res.json({
    token: signToken(user),
    user: { id: user._id, name: user.name, email: user.email, household: user.household },
  });
});

// POST /api/auth/change-password — requires the current password, so a phone
// left unlocked can't be used to lock the owner out of their own account.
router.post('/change-password', requireAuth, async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  if (typeof currentPassword !== 'string' || typeof newPassword !== 'string') {
    return res.status(400).json({ error: 'Both the current and the new password are required' });
  }
  const weak = passwordProblem(newPassword, 'New password');
  if (weak) return res.status(400).json({ error: weak });

  const user = await User.findById(req.userId);
  if (!user) return res.status(404).json({ error: 'Account not found' });

  const key = keyFor('password', req.userId);
  const wait = await take(key);
  if (wait > 0) return tooSoon(res, wait);
  const valid = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!valid) return res.status(401).json({ error: 'Current password is incorrect' });
  await forgive(key);

  if (await bcrypt.compare(newPassword, user.passwordHash)) {
    return res.status(400).json({ error: 'The new password must be different from the current one' });
  }

  user.passwordHash = await bcrypt.hash(newPassword, 10);
  // Signs out every other phone; this one gets a fresh token below.
  user.tokenVersion = (user.tokenVersion || 0) + 1;
  await user.save();

  logAction({
    userId: req.userId,
    userName: req.userName,
    householdId: req.householdId,
    action: 'update',
    entityType: 'auth',
    // Deliberately no password material in the audit trail.
    details: { change: 'password' },
  });

  res.json({ ok: true, token: signToken(user) });
});

// Stateless JWT — logout is a client-side token clear. This endpoint exists
// so the client has a consistent call to make (and a hook point later if we
// ever add refresh tokens / a denylist).
//
// It also stops notifications to the phone that is signing out. An app that
// sends its push token clears only that one; 1.3.0 and older do not say which
// phone they are, and there the account's one stored phone is cleared, which
// registers again the next time the app is opened on it.
router.post('/logout', requireAuth, async (req, res) => {
  const { expoPushToken } = req.body || {};
  await User.updateOne(
    { _id: req.userId, ...(isPushToken(expoPushToken) ? { expoPushToken } : {}) },
    { expoPushToken: null }
  );
  logAction({
    userId: req.userId,
    userName: req.userName,
    householdId: req.householdId,
    action: 'logout',
    entityType: 'auth',
  });
  res.json({ ok: true });
});

router.get('/me', requireAuth, async (req, res) => {
  const user = await User.findById(req.userId).select('name email household');
  if (!user) return res.status(404).json({ error: 'User not found' });
  // Shaped the same as /login's response (id, not _id) so the client can
  // rely on user.id consistently whether it just logged in or restored
  // an existing session on app restart.
  res.json({ user: { id: user._id, name: user.name, email: user.email, household: user.household } });
});

// Members of the caller's household — used to pick "whose personal savings"
// etc. Scoped: unscoped, this leaked every account on the server.
router.get('/users', requireAuth, async (req, res) => {
  if (!req.householdId) return res.json({ users: [] });
  // In join order, because the colour each member gets is their position in
  // this list. Membership carries that order per household; a user document
  // cannot, since somebody can be first in one household and third in another.
  const users = await membersOf(req.householdId);
  res.json({ users });
});

module.exports = router;
