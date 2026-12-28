// The rules around a mailed code: how often one is sent, how many times one
// may be guessed, and that each is used once.
//
// Kept apart from the accounts, and the same whether or not there is one, so
// that nothing here can be used to find out who has an account.
//
// Every step is a single conditional write. Reading a counter, deciding, and
// writing it back lets any number of requests that arrive together all read
// the same old value, which would make the limits below no limits at all.
const crypto = require('crypto');
const MailedCode = require('../models/MailedCode');
const User = require('../models/User');
const { keyFor } = require('./slowDown');

const CODE_TTL_MS = 15 * 60 * 1000;
const RESEND_GAP_MS = 60 * 1000;
const TRIES_PER_CODE = 5;
// Per address and per day, so that asking for a new code does not buy another
// five guesses.
const WINDOW_MS = 24 * 60 * 60 * 1000;
const CODES_PER_WINDOW = 5;
const WRONG_PER_WINDOW = 10;

const idFor = (about, email) => keyFor(about, email);
const hashCode = (id, code) => crypto.createHmac('sha256', process.env.JWT_SECRET).update(`${id}:${code}`).digest('hex');
const ago = (now, ms) => new Date(now - ms);
// `$not` rather than `$lt`: it also matches where there is no value yet.
const under = (n) => ({ $not: { $gte: n } });

// Starts a new day of counting when the last one is over.
const rollWindow = (id, now) =>
  MailedCode.updateOne(
    { _id: id, windowStartedAt: { $lte: ago(now, WINDOW_MS) } },
    { windowStartedAt: new Date(now), codes: 0, wrong: 0 }
  );

// The code to mail, or null when the address has had its share for now.
async function issue(about, email) {
  const id = idFor(about, email);
  const now = Date.now();
  await rollWindow(id, now);
  const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  try {
    await MailedCode.updateOne(
      { _id: id, sentAt: { $not: { $gt: ago(now, RESEND_GAP_MS) } }, codes: under(CODES_PER_WINDOW), wrong: under(WRONG_PER_WINDOW) },
      {
        $set: {
          codeHash: hashCode(id, code),
          expiresAt: new Date(now + CODE_TTL_MS),
          sentAt: new Date(now),
          tries: 0,
          // Not before the day of counting is over.
          forgetAt: new Date(now + WINDOW_MS + CODE_TTL_MS),
        },
        $inc: { codes: 1 },
        $setOnInsert: { windowStartedAt: new Date(now) },
      },
      { upsert: true }
    );
    return code;
  } catch (err) {
    // It is there and did not match: too soon, or too many.
    if (err.code === 11000) return null;
    throw err;
  }
}

// The mail never left: the next one may be asked for straight away, and this
// one does not count.
async function withdraw(about, email, code) {
  const id = idFor(about, email);
  await MailedCode.updateOne({ _id: id, codeHash: hashCode(id, code) }, { $unset: { codeHash: 1, sentAt: 1 }, $inc: { codes: -1 } });
}

// Whether the code is right, which uses it up. The guess is counted first and
// compared afterwards.
async function redeem(about, email, code) {
  const id = idFor(about, email);
  const now = Date.now();
  await rollWindow(id, now);
  const row = await MailedCode.findOneAndUpdate(
    { _id: id, codeHash: { $ne: null }, expiresAt: { $gt: new Date(now) }, tries: under(TRIES_PER_CODE), wrong: under(WRONG_PER_WINDOW) },
    { $inc: { tries: 1, wrong: 1 } },
    { new: true }
  ).lean();
  if (row?.codeHash !== hashCode(id, code)) return false;
  // The right guess was counted as wrong when it came in. Matches once, also
  // for two requests with the same code.
  const used = await MailedCode.updateOne({ _id: id, codeHash: row.codeHash }, { $unset: { codeHash: 1, sentAt: 1 }, $inc: { wrong: -1 } });
  return used.modifiedCount === 1;
}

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

module.exports = { idFor, mailCode, redeem, BAD_CODE };
