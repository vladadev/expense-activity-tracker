// The code that asks to be let into a household.
const crypto = require('crypto');
const Household = require('../models/Household');

// Unambiguous alphabet: no O/0, I/1, or similar-looking pairs, because these
// codes get read aloud or typed from a screenshot.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const LENGTH = 10;
// What 1.3.0 as first installed can type and show. Goes away once both phones
// have the update that knows the long one.
const OLD_LENGTH = 6;
const TTL_HOURS = 24;

const randomCode = (length) => Array.from({ length }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]).join('');

// Keyed, so that a copy of the database is not enough to try codes against it.
const hashOf = (code) => crypto.createHmac('sha256', process.env.JWT_SECRET).update(`invite:${code}`).digest('hex');

const NONE = { inviteCode: null, inviteCodeHash: null, inviteCodeExpiresAt: null };

// Makes a code and cancels the one before it. The long one is given out once,
// here, and only its hash is kept.
async function mint(householdId, { old = false } = {}) {
  const expiresAt = new Date(Date.now() + TTL_HOURS * 60 * 60 * 1000);
  for (let attempt = 0; attempt < 10; attempt++) {
    const code = randomCode(old ? OLD_LENGTH : LENGTH);
    try {
      await Household.updateOne(
        { _id: householdId },
        { ...NONE, ...(old ? { inviteCode: code } : { inviteCodeHash: hashOf(code) }), inviteCodeExpiresAt: expiresAt }
      );
      return { inviteCode: code, expiresAt };
    } catch (err) {
      // Somebody else's live code, by chance.
      if (err.code !== 11000) throw err;
    }
  }
  throw new Error('Could not generate a unique invite code');
}

// As typed: small letters, spaces and dashes are all fine.
function clean(value) {
  return typeof value === 'string' ? value.toUpperCase().replace(/[^A-Z0-9]/g, '') : '';
}

const liveWith = (code) => ({
  ...(code.length === OLD_LENGTH ? { inviteCode: code } : { inviteCodeHash: hashOf(code) }),
  inviteCodeExpiresAt: { $gt: new Date() },
});

const findByCode = (code) => Household.findOne(liveWith(code));

// Uses the code up. False when somebody else got there first: the check and
// the clearing are one write, so a code lets exactly one person ask.
async function useUp(householdId, code) {
  const res = await Household.updateOne({ _id: householdId, ...liveWith(code) }, NONE);
  return res.modifiedCount === 1;
}

module.exports = { mint, clean, findByCode, useUp, NONE };
