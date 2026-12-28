// The second step at sign-in: six digits from an app for codes, after the
// password. For whoever turns it on.
//
// Ten codes are given out with it, each good once, for when the phone is gone.
// And because people lose those too, it can be asked to be turned off with the
// mailbox alone. That takes three days, in which every signed-in phone and the
// mailbox say so and one tap keeps it on. Nobody is locked out for good, and
// whoever only got into the mailbox has three days in which to be noticed.
const { TOTP, Secret } = require('otpauth');
const TwoStep = require('../models/TwoStep');
const { hasKey, seal, open, markOf } = require('./secretBox');
const { randomCode, clean } = require('./typedCodes');
const { sendToPeople } = require('./actionPush');
const { tell } = require('./mails');

const HOW_MANY = 10;
const PERIOD_S = 30;
const SETUP_MS = 60 * 60 * 1000;
const WAIT_MS = 3 * 24 * 60 * 60 * 1000;

const appFor = (secret, label = '') =>
  new TOTP({ issuer: 'Pond Keep', label, secret: Secret.fromBase32(secret), algorithm: 'SHA1', digits: 6, period: PERIOD_S });

const markFor = (userId, code) => markOf(`${userId}:${code}`);

function newCodes(userId) {
  const codes = Array.from({ length: HOW_MANY }, randomCode);
  return { shown: codes.map((c) => `${c.slice(0, 5)}-${c.slice(5)}`), kept: codes.map((c) => markFor(userId, c)) };
}

// The second step of this account, or null when it has none. `user` is
// { _id, name, email, lang }: turning off after the three days happens here, the
// first time anybody asks, and is told to its owner.
async function stepOf(user) {
  const row = await TwoStep.findOne({ _id: user._id, confirmedAt: { $ne: null } }).lean();
  if (!row?.offAt || row.offAt > new Date()) return row;
  const gone = await TwoStep.deleteOne({ _id: user._id, offAt: row.offAt });
  if (gone.deletedCount) tell(user, 'twoStepOff');
  return null;
}

// The secret for the app for codes. Null when it is on already.
async function begin(user) {
  const secret = new Secret({ size: 20 }).base32;
  try {
    await TwoStep.updateOne(
      { _id: user._id, confirmedAt: null },
      { $set: { secret: seal(secret, user._id), lastStep: 0, codes: [], startedUntil: new Date(Date.now() + SETUP_MS) } },
      { upsert: true }
    );
  } catch (err) {
    // There is one, and it is confirmed.
    if (err.code === 11000) return null;
    throw err;
  }
  return { secret, link: appFor(secret, user.email).toString() };
}

// Uses up the code the app for codes shows. The half-minute before and after
// count as well, for a slow hand or a clock that is off, but never one that is
// not later than the last: a code seen over somebody's shoulder is spent.
async function useAppCode(row, code, change = {}) {
  const delta = appFor(open(row.secret, row._id)).validate({ token: code, window: 1 });
  if (delta === null) return false;
  const step = Math.floor(Date.now() / 1000 / PERIOD_S) + delta;
  const used = await TwoStep.updateOne(
    { _id: row._id, secret: row.secret, confirmedAt: row.confirmedAt, lastStep: { $lt: step } },
    { ...change, $set: { lastStep: step, ...change.$set } }
  );
  return used.modifiedCount === 1;
}

// Turns it on with the first code. The ten codes, or null.
async function confirm(user, typed) {
  const row = await TwoStep.findOne({ _id: user._id, confirmedAt: null }).lean();
  if (!row) return null;
  const { shown, kept } = newCodes(user._id);
  const change = { $set: { confirmedAt: new Date(), codes: kept }, $unset: { startedUntil: 1 } };
  if (!(await useAppCode(row, clean(typed), change))) return null;
  tell(user, 'twoStepOn');
  return shown;
}

// Whether what was typed is right, which uses it up: { left } codes to keep
// when it was one of those, {} when it came from the app, null when it is not
// right.
async function check(row, typed) {
  const code = clean(typed);
  if (/^\d{6}$/.test(code)) return (await useAppCode(row, code)) ? {} : null;
  const mark = markFor(row._id, code);
  const now = await TwoStep.findOneAndUpdate({ _id: row._id, codes: mark }, { $pull: { codes: mark } }, { new: true }).lean();
  return now && { left: now.codes.length };
}

async function replaceCodes(user) {
  const { shown, kept } = newCodes(user._id);
  await TwoStep.updateOne({ _id: user._id }, { codes: kept });
  tell(user, 'twoStepCodes');
  return shown;
}

async function turnOff(user) {
  await TwoStep.deleteOne({ _id: user._id });
  tell(user, 'twoStepOff');
}

// Off in three days. Asking again does not move the day, either way.
async function askOff(user) {
  const offAt = new Date(Date.now() + WAIT_MS);
  const asked = await TwoStep.updateOne({ _id: user._id, offAt: null }, { offAt });
  if (!asked.modifiedCount) return (await TwoStep.findById(user._id).select('offAt').lean())?.offAt || null;
  tell(user, 'twoStepLost');
  sendToPeople([String(user._id)], 'Isključuje se prijava u dva koraka', 'Za 3 dana. Ako to nisi ti, dodirni i zadrži je.', {
    entityType: 'twoStep',
    action: 'lost',
  }).catch((err) => console.error('Failed to send a sign-in push:', err.message));
  return offAt;
}

const keepOn = (userId) => TwoStep.updateOne({ _id: userId }, { offAt: null });

module.exports = { isOffered: hasKey, stepOf, begin, confirm, check, replaceCodes, turnOff, askOff, keepOn };
