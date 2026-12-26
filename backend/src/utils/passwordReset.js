// The rules around a mailed reset code: how often one is sent, how many times
// one may be guessed, and that each is used once.
//
// Every step is a single conditional write. Reading a counter, deciding, and
// writing it back lets any number of requests that arrive together all read
// the same old value, which made the limits below no limits at all.
const crypto = require('crypto');
const User = require('../models/User');

const CODE_TTL_MS = 15 * 60 * 1000;
const RESEND_GAP_MS = 60 * 1000;
const TRIES_PER_CODE = 5;
// Per account and per day, so that asking for a new code does not buy another
// five guesses.
const WINDOW_MS = 24 * 60 * 60 * 1000;
const CODES_PER_WINDOW = 5;
const WRONG_PER_WINDOW = 10;

const hashCode = (code) => crypto.createHash('sha256').update(String(code)).digest('hex');

// Starts a new day of counting when the last one is over, or was never begun.
async function rollWindow(email, now) {
  await User.updateOne(
    { email, $or: [{ resetWindowStartedAt: null }, { resetWindowStartedAt: { $lte: new Date(now - WINDOW_MS) } }] },
    { resetWindowStartedAt: new Date(now), resetCodesInWindow: 0, resetWrongInWindow: 0 }
  );
}

// { user, code } when a code should be mailed. Null when there is no such
// account, or it has had its share of codes or of wrong guesses.
async function issueCode(email) {
  const now = Date.now();
  await rollWindow(email, now);
  const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  const user = await User.findOneAndUpdate(
    {
      email,
      $or: [{ resetCodeSentAt: null }, { resetCodeSentAt: { $lte: new Date(now - RESEND_GAP_MS) } }],
      resetCodesInWindow: { $lt: CODES_PER_WINDOW },
      resetWrongInWindow: { $lt: WRONG_PER_WINDOW },
    },
    {
      $set: {
        resetCodeHash: hashCode(code),
        resetCodeExpiresAt: new Date(now + CODE_TTL_MS),
        resetCodeSentAt: new Date(now),
        resetAttempts: 0,
      },
      $inc: { resetCodesInWindow: 1 },
    },
    { new: true }
  );
  return user && { user, code };
}

// The mail never left: the next request may try again straight away, and the
// code does not count.
async function withdrawCode(user, code) {
  await User.updateOne(
    { _id: user._id, resetCodeHash: hashCode(code) },
    { $set: { resetCodeHash: null, resetCodeExpiresAt: null, resetCodeSentAt: null }, $inc: { resetCodesInWindow: -1 } }
  );
}

// Counts the guess first and compares afterwards. { user } when it is right;
// { triesLeft } when it is wrong; neither when no code could be guessed at.
async function tryCode(email, code) {
  const now = Date.now();
  await rollWindow(email, now);
  const user = await User.findOneAndUpdate(
    {
      email,
      resetCodeHash: { $ne: null },
      resetCodeExpiresAt: { $gt: new Date(now) },
      // `$not` rather than `$lt`: it also matches an account that has no
      // counter yet.
      resetAttempts: { $not: { $gte: TRIES_PER_CODE } },
      resetWrongInWindow: { $lt: WRONG_PER_WINDOW },
    },
    { $inc: { resetAttempts: 1, resetWrongInWindow: 1 } },
    { new: true }
  );
  if (!user) return {};
  if (hashCode(code) === user.resetCodeHash) return { user };
  return { triesLeft: Math.min(TRIES_PER_CODE - user.resetAttempts, WRONG_PER_WINDOW - user.resetWrongInWindow) };
}

// Sets the password and uses the code up, in one write. Null when another
// request got there first with the same code.
async function finishReset(user, passwordHash) {
  return User.findOneAndUpdate(
    { _id: user._id, resetCodeHash: user.resetCodeHash },
    {
      $set: { passwordHash, resetCodeHash: null, resetCodeExpiresAt: null, resetCodeSentAt: null, resetAttempts: 0, expoPushToken: null },
      // The right guess was counted as wrong when it came in. And every phone
      // signed in with the old password is signed out.
      $inc: { resetWrongInWindow: -1, tokenVersion: 1 },
    },
    { new: true }
  );
}

module.exports = { issueCode, withdrawCode, tryCode, finishReset };
