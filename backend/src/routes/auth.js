const express = require('express');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { sendMail, isConfigured } = require('../utils/mailer');
const User = require('../models/User');
const { signToken } = require('../utils/jwt');
const requireAuth = require('../middleware/auth');
const { logAction } = require('../utils/audit');
const { createHouseholdFor, membersOf } = require('../utils/household');
const { cleanName, MAX_NAME } = require('../utils/names');

const router = express.Router();

// POST /api/auth/register — creates the account AND its own household, so a
// new user can start tracking immediately and invite a partner later.
router.post('/register', async (req, res) => {
  const { name, email, password } = req.body;
  if (typeof name !== 'string' || typeof email !== 'string' || typeof password !== 'string') {
    return res.status(400).json({ error: 'Name, email, and password are required' });
  }
  if (!name.trim()) return res.status(400).json({ error: 'Name is required' });
  const accountName = cleanName(name);
  if (!accountName) return res.status(400).json({ error: `Enter a name of up to ${MAX_NAME} ordinary characters` });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'Enter a valid email address' });
  }
  if (password.length < 8) {
    return res.status(400).json({ error: 'Password must be at least 8 characters' });
  }

  const existing = await User.findOne({ email: email.toLowerCase() });
  if (existing) return res.status(409).json({ error: 'An account with this email already exists' });

  const passwordHash = await bcrypt.hash(password, 10);
  const user = await User.create({ name: accountName, email: email.toLowerCase(), passwordHash });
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

  const user = await User.findOne({ email: email.toLowerCase() });
  if (!user) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }

  const valid = await bcrypt.compare(password, user.passwordHash);
  if (!valid) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }

  const token = signToken(user);
  logAction({
    userId: user._id,
    userName: user.name,
    householdId: user.household,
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
// screen that asked for it.
const RESET_TTL_MS = 15 * 60 * 1000;
const RESEND_GAP_MS = 60 * 1000;
const MAX_RESET_TRIES = 5;
const hashCode = (code) => crypto.createHash('sha256').update(String(code)).digest('hex');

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
  const { email, lang } = req.body;
  if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    return res.status(400).json({ error: 'Enter a valid email address' });
  }
  if (!isConfigured()) {
    return res.status(503).json({ error: 'Email is not set up on the server yet' });
  }

  const user = await User.findOne({ email: email.trim().toLowerCase() });
  const now = Date.now();
  if (user && !(user.resetCodeSentAt && now - user.resetCodeSentAt.getTime() < RESEND_GAP_MS)) {
    const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
    user.resetCodeHash = hashCode(code);
    user.resetCodeExpiresAt = new Date(now + RESET_TTL_MS);
    user.resetCodeSentAt = new Date(now);
    user.resetAttempts = 0;
    await user.save();

    const mail = (lang === 'en' ? RESET_MAIL.en : RESET_MAIL.sr)(user.name, code);
    try {
      await sendMail({ to: user.email, ...mail });
    } catch (err) {
      // Let the next request try again straight away.
      user.resetCodeSentAt = null;
      await user.save();
      return res.status(502).json({ error: 'Could not send the email. Try again.' });
    }
  }
  res.json({ ok: true });
});

// POST /api/auth/reset-password { email, code, password } — sets the new
// password and signs in, so the person lands in the app rather than back on
// the login form typing what they have just chosen.
router.post('/reset-password', async (req, res) => {
  const { email, code, password } = req.body;
  if (typeof email !== 'string' || typeof code !== 'string' || typeof password !== 'string') {
    return res.status(400).json({ error: 'Email, code and new password are required' });
  }
  if (password.length < 8) {
    return res.status(400).json({ error: 'Password must be at least 8 characters' });
  }

  const user = await User.findOne({ email: email.trim().toLowerCase() });
  const usable =
    user &&
    user.resetCodeHash &&
    user.resetCodeExpiresAt &&
    user.resetCodeExpiresAt.getTime() > Date.now() &&
    user.resetAttempts < MAX_RESET_TRIES;
  if (!usable) {
    return res.status(400).json({ error: 'The code has expired. Ask for a new one.', code: 'expired' });
  }

  if (hashCode(code.trim()) !== user.resetCodeHash) {
    user.resetAttempts += 1;
    await user.save();
    const left = MAX_RESET_TRIES - user.resetAttempts;
    return res.status(400).json({
      error: left > 0 ? 'That code is not right.' : 'The code has expired. Ask for a new one.',
      code: left > 0 ? 'wrong' : 'expired',
      triesLeft: left,
    });
  }

  user.passwordHash = await bcrypt.hash(password, 10);
  user.resetCodeHash = null;
  user.resetCodeExpiresAt = null;
  user.resetCodeSentAt = null;
  user.resetAttempts = 0;
  user.tokenVersion = (user.tokenVersion || 0) + 1;
  await user.save();

  logAction({
    userId: user._id,
    userName: user.name,
    householdId: user.household,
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
  if (newPassword.length < 8) {
    return res.status(400).json({ error: 'New password must be at least 8 characters' });
  }

  const user = await User.findById(req.userId);
  if (!user) return res.status(404).json({ error: 'Account not found' });

  const valid = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!valid) return res.status(401).json({ error: 'Current password is incorrect' });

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
router.post('/logout', requireAuth, (req, res) => {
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
