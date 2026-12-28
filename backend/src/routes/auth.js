const express = require('express');
const { setTimeout: sleep } = require('node:timers/promises');
const { isConfigured } = require('../utils/mailer');
const { mail, tell } = require('../utils/mails');
const { issue, withdraw, redeem } = require('../utils/mailedCodes');
const { inBackground } = require('../utils/background');
const passwords = require('../utils/passwords');
const User = require('../models/User');
const Session = require('../models/Session');
const { startSession, renew, keepSession } = require('../utils/sessions');
const { id: anId, read } = require('../utils/fields');
const requireAuth = require('../middleware/auth');
const { logAction } = require('../utils/audit');
const { createHouseholdFor, membersOf, signInHousehold } = require('../utils/household');
const { cleanName, MAX_NAME } = require('../utils/names');
const { cleanEmail, checkNewPassword } = require('../utils/credentials');
const { keyFor, placeOf, take, forgive, tooSoon } = require('../utils/slowDown');

const router = express.Router();

// An app that knows about sessions says so with { format: 2 }. The one inside the
// 1.3.0 installer does not, until it has loaded its first update. It could do
// nothing with what it would get, so it is stopped here: before an account is
// made, a mailed code used up or a wrong password counted. It shows these words
// as they are and does not say its language, hence both.
function knowsSessions(req, res, next) {
  if (req.body?.format === 2) return next();
  res.status(400).json({
    error:
      'Aplikacija mora da se ažurira. Zatvori je, otvori ponovo i pokušaj još jednom.\n\n' +
      'The app needs an update. Close it, open it again and try once more.',
    code: 'UPDATE_APP',
  });
}

// The one answer for a code that cannot be used: wrong, too old, used already,
// guessed at too often, or for an address nobody asked a code for. Which one it
// was would tell whether there is an account. In both languages, for an app
// that shows the words as they are.
const BAD_CODE = {
  error:
    'Kod nije tačan ili je istekao. Proveri ga ili zatraži novi.\n\n' +
    'That code is not right or has expired. Check it or ask for a new one.',
  code: 'BAD_CODE',
};

const NO_MAIL = { error: 'Email is not set up on the server yet' };

// The language a screen was in, for the mails. Null when it did not say. For
// somebody without an account, or who has not chosen one: the screens before
// signing in do not know what the account is set to.
const langOf = ({ lang }) => (lang === 'en' || lang === 'sr' ? lang : null);

// Mails a code, unless the address has had its share. `send` gets the code and
// the account, or null for an address without one. The same work either way.
async function mailCode(about, email, send) {
  const code = await issue(about, email);
  const user = await User.findOne({ email }).select('name lang').lean();
  if (!code) return;
  try {
    await send(code, user);
  } catch (err) {
    await withdraw(about, email, code);
    throw err;
  }
}

// What a new account is made of, as it will be kept, or { error } when it cannot
// be made of this.
async function readAccount(body) {
  const { name, password } = body;
  if (typeof name !== 'string' || typeof body.email !== 'string' || typeof password !== 'string') {
    return { error: 'Name, email, and password are required' };
  }
  if (!name.trim()) return { error: 'Name is required' };
  const accountName = cleanName(name);
  if (!accountName) return { error: `Enter a name of up to ${MAX_NAME} ordinary characters` };
  const email = cleanEmail(body.email);
  if (!email) return { error: 'Enter a valid email address' };
  await checkNewPassword(password, { rules: body.rules });
  return { name: accountName, email, password };
}

const TAKEN = { error: 'An account with this email already exists', code: 'TAKEN' };

// Creates the account AND its own household, so a new user can start tracking
// immediately and invite a partner later. Null when the address has one.
async function makeAccount({ name, email, password }, more = {}) {
  const passwordHash = await passwords.hash(password);
  let user;
  try {
    user = await User.create({ name, email, passwordHash, ...more });
  } catch (err) {
    if (err.code === 11000) return null;
    throw err;
  }
  const household = await createHouseholdFor(user);
  logAction({
    userId: user._id,
    userName: user.name,
    householdId: household._id,
    action: 'create',
    entityType: 'auth',
  });
  return user;
}

// An account as its own app sees it: `id`, not `_id`, and the same however it
// was asked for.
const shownToSelf = ({ _id, name, email, household, lang }) => ({ id: _id, name, email, household, lang: lang || null });

// The answer to every way of signing in.
const signedIn = async (user, device) => ({
  ...(await startSession(user, device)),
  user: shownToSelf(user),
});

// POST /api/auth/register — in one step, for the app that has no screen for the
// code. It tells whether an address has an account, so it goes once the phones
// have the other one.
router.post('/register', knowsSessions, async (req, res) => {
  const account = await readAccount(req.body);
  if (account.error) return res.status(400).json({ error: account.error });
  if (await User.exists({ email: account.email })) return res.status(409).json(TAKEN);
  const user = await makeAccount(account);
  if (!user) return res.status(409).json(TAKEN);
  res.status(201).json(await signedIn(user, req.body.device));
});

// POST /api/auth/register/start { name, email, password, lang } — checks the
// form and mails a code. Whoever already has an account gets a mail that says
// so instead; the answer here is the same, and at once.
router.post('/register/start', knowsSessions, async (req, res) => {
  const account = await readAccount(req.body);
  if (account.error) return res.status(400).json({ error: account.error });
  if (!isConfigured()) return res.status(503).json(NO_MAIL);

  res.json({ ok: true });
  const { email } = account;
  const lang = langOf(req.body);
  inBackground('Mailing a sign-up code', () =>
    mailCode('signup', email, (code, user) =>
      user ? mail('haveAccount', { to: email, lang: user.lang || lang, name: user.name }) : mail('signup', { to: email, lang, code })
    )
  );
});

// POST /api/auth/register/finish { name, email, password, code, lang, device }
router.post('/register/finish', knowsSessions, async (req, res) => {
  const account = await readAccount(req.body);
  if (account.error) return res.status(400).json({ error: account.error });
  if (typeof req.body.code !== 'string') return res.status(400).json({ error: 'The code is required' });

  if (!(await redeem('signup', account.email, req.body.code.trim()))) return res.status(400).json(BAD_CODE);
  const user = await makeAccount(account, { emailConfirmedAt: new Date(), lang: langOf(req.body) });
  if (!user) return res.status(409).json(TAKEN);
  res.status(201).json(await signedIn(user, req.body.device));
});

// A refused sign-in is answered this long after it came in, and no sooner. How
// long the looking up and comparing took would otherwise tell whether there is
// an account.
const REFUSAL_MS = process.env.NODE_ENV === 'test' ? Number(process.env.REFUSAL_MS_IN_TESTS) || 0 : 700;

router.post('/login', knowsSessions, async (req, res) => {
  const cameIn = Date.now();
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
  if (!(await passwords.matches(password, user?.passwordHash))) {
    await sleep(cameIn + REFUSAL_MS - Date.now());
    return res.status(401).json({ error: 'Invalid email or password' });
  }
  await forgive(key);
  if (passwords.outdated(user.passwordHash)) {
    // Only over the one just compared: it may be changing at this very moment.
    await User.updateOne({ _id: user._id, passwordHash: user.passwordHash }, { passwordHash: await passwords.hash(password) });
  }
  // Every one, not only those on a device not seen before: a device is known by
  // a name anybody can send.
  tell(user, 'signIn', { device: cleanName(req.body.device) });

  logAction({
    userId: user._id,
    userName: user.name,
    householdId: await signInHousehold(user),
    action: 'login',
    entityType: 'auth',
  });
  res.json(await signedIn(user, req.body.device));
});

// A forgotten password, in two calls. The code is mailed rather than a link,
// because a link would have to open the app, and a code can be typed into the
// screen that asked for it. The limits live in utils/mailedCodes.js.

// POST /api/auth/forgot-password { email, lang } — always answers the same,
// and at once, whether or not the account exists. So it cannot say either when
// the mail did not leave; asking again after a minute sends another.
router.post('/forgot-password', async (req, res) => {
  const email = cleanEmail(req.body.email);
  if (!email) return res.status(400).json({ error: 'Enter a valid email address' });
  if (!isConfigured()) return res.status(503).json(NO_MAIL);

  res.json({ ok: true });
  const lang = langOf(req.body);
  inBackground('Mailing a reset code', () =>
    mailCode('reset', email, (code, user) => user && mail('reset', { to: email, lang: user.lang || lang, name: user.name, code }))
  );
});

// POST /api/auth/reset-password { email, code, password } — sets the new
// password and signs in, so the person lands in the app rather than back on
// the login form typing what they have just chosen.
router.post('/reset-password', knowsSessions, async (req, res) => {
  const { code, password } = req.body;
  if (typeof req.body.email !== 'string' || typeof code !== 'string' || typeof password !== 'string') {
    return res.status(400).json({ error: 'Email, code and new password are required' });
  }
  const email = cleanEmail(req.body.email);
  if (!email) return res.status(400).json({ error: 'Enter a valid email address' });
  await checkNewPassword(password, { rules: req.body.rules });

  if (!(await redeem('reset', email, code.trim()))) return res.status(400).json(BAD_CODE);
  // Every phone signed in with the old password is signed out.
  const user = await User.findOneAndUpdate(
    { email },
    {
      $set: {
        passwordHash: await passwords.hash(password),
        // The code came back from the mailbox, which confirms the address too.
        emailConfirmedAt: new Date(),
      },
      $inc: { tokenVersion: 1 },
    },
    { new: true }
  );
  if (!user) return res.status(400).json(BAD_CODE);
  tell(user, 'newPassword');

  logAction({
    userId: user._id,
    userName: user.name,
    householdId: await signInHousehold(user),
    action: 'update',
    entityType: 'auth',
    details: { change: 'password-reset' },
  });

  res.json(await signedIn(user, req.body.device));
});

// POST /api/auth/change-password — requires the current password, so a phone
// left unlocked can't be used to lock the owner out of their own account.
router.post('/change-password', requireAuth, async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  if (typeof currentPassword !== 'string' || typeof newPassword !== 'string') {
    return res.status(400).json({ error: 'Both the current and the new password are required' });
  }
  await checkNewPassword(newPassword, { rules: req.body.rules, field: 'newPassword' });

  const user = await User.findById(req.userId);
  if (!user) return res.status(404).json({ error: 'Account not found' });

  const key = keyFor('password', req.userId);
  const wait = await take(key);
  if (wait > 0) return tooSoon(res, wait);
  if (!(await passwords.matches(currentPassword, user.passwordHash))) return res.status(401).json({ error: 'Current password is incorrect' });
  await forgive(key);

  if (await passwords.matches(newPassword, user.passwordHash)) {
    return res.status(400).json({ error: 'The new password must be different from the current one' });
  }

  user.passwordHash = await passwords.hash(newPassword);
  // Signs out every other phone; this one gets a fresh token below.
  user.tokenVersion = (user.tokenVersion || 0) + 1;
  await user.save();
  const token = await keepSession(user, req.sessionId);
  tell(user, 'newPassword');

  logAction({
    userId: req.userId,
    userName: req.userName,
    householdId: req.householdId,
    action: 'update',
    entityType: 'auth',
    // Deliberately no password material in the audit trail.
    details: { change: 'password' },
  });

  res.json({ ok: true, token });
});

// POST /api/auth/refresh { refreshToken } — the next pair of tokens. Without
// a sign-in: the short token has usually expired, which is why it is asked.
router.post('/refresh', async (req, res) => {
  const { refused, ...tokens } = await renew(req.body.refreshToken);
  if (refused) return res.status(401).json({ error: 'Sign in again.', code: refused });
  res.json(tokens);
});

// GET /api/auth/sessions — the devices this account is signed in on, the one
// asking first. One's own only: a partner's phone is the partner's business.
router.get('/sessions', requireAuth, async (req, res) => {
  const { tokenVersion } = await User.findById(req.userId).select('tokenVersion').lean();
  const rows = await Session.find({
    user: req.userId,
    tv: tokenVersion || 0,
    expiresAt: { $gt: new Date() },
    // One never used is an answer that was lost, not a device.
    $or: [{ confirmed: true }, { generation: { $gt: 0 } }],
  })
    .sort({ lastUsedAt: -1 })
    .lean();
  const sessions = rows.map((s) => ({
    id: s._id,
    device: s.device,
    createdAt: s.createdAt,
    lastUsedAt: s.lastUsedAt,
    current: String(s._id) === String(req.sessionId),
  }));
  res.json({ sessions: sessions.sort((a, b) => b.current - a.current) });
});

router.delete('/sessions/:id', requireAuth, async (req, res) => {
  const { id } = read(req.params, { id: anId });
  const gone = await Session.deleteOne({ _id: id, user: req.userId });
  if (!gone.deletedCount) return res.status(404).json({ error: 'That device is not signed in' });
  res.json({ ok: true });
});

// POST /api/auth/sessions/end-others — every device but this one. The token
// version goes up as well, so that nothing signed before now counts any more,
// whatever it says it belongs to.
router.post('/sessions/end-others', requireAuth, async (req, res) => {
  await Session.deleteMany({ user: req.userId, _id: { $ne: req.sessionId } });
  const user = await User.findByIdAndUpdate(req.userId, { $inc: { tokenVersion: 1 } }, { new: true });
  const token = await keepSession(user, req.sessionId);
  res.json({ ok: true, token });
});

// Ends this device's session, and with it the notifications it was getting.
router.post('/logout', requireAuth, async (req, res) => {
  await Session.deleteOne({ _id: req.sessionId });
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
  const user = await User.findById(req.userId).select('name email household lang');
  if (!user) return res.status(404).json({ error: 'User not found' });
  res.json({ user: shownToSelf(user) });
});

// PUT /api/auth/lang { lang } — the language chosen in the app, which is the
// one this account's mails are written in.
router.put('/lang', requireAuth, async (req, res) => {
  const lang = langOf(req.body);
  if (!lang) return res.status(400).json({ error: 'Unknown language' });
  await User.updateOne({ _id: req.userId }, { lang });
  res.json({ ok: true });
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
