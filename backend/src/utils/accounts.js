// Making an account, and what its own app gets on signing in.
const User = require('../models/User');
const passwords = require('./passwords');
const { createHouseholdFor, signInHousehold } = require('./household');
const { startSession } = require('./sessions');
const { logAction } = require('./audit');
const { cleanName } = require('./names');
const { tell } = require('./mails');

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

// The end of a sign-in with a password, whether it took one step or two.
// `codesLeft` when the second was one of the codes to keep.
async function finishSignIn(user, device, { codesLeft } = {}) {
  // Every one, not only those on a device not seen before: a device is known by
  // a name anybody can send.
  tell(user, 'signIn', { device: cleanName(device), codesLeft });
  logAction({
    userId: user._id,
    userName: user.name,
    householdId: await signInHousehold(user),
    action: 'login',
    entityType: 'auth',
  });
  return signedIn(user, device);
}

// The end of a forgotten password: sets the new one and signs in. Every phone
// signed in with the old one is signed out.
async function setForgotten({ _id }, password, device) {
  const user = await User.findByIdAndUpdate(
    _id,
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
  tell(user, 'newPassword');
  logAction({
    userId: user._id,
    userName: user.name,
    householdId: await signInHousehold(user),
    action: 'update',
    entityType: 'auth',
    details: { change: 'password-reset' },
  });
  return signedIn(user, device);
}

module.exports = { makeAccount, shownToSelf, signedIn, finishSignIn, setForgotten };
