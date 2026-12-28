// Making an account, and what its own app gets on signing in.
const User = require('../models/User');
const passwords = require('./passwords');
const { createHouseholdFor } = require('./household');
const { startSession } = require('./sessions');
const { logAction } = require('./audit');

// Creates the account AND its own household, so a new user can start tracking
// immediately and invite a partner later. Null when the address has one. What
// it is made of has been checked by whoever calls this.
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

module.exports = { makeAccount, shownToSelf, signedIn };
