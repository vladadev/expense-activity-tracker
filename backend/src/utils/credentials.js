// What counts as an email address and as a new password, for every route and
// script that takes one.
const { Invalid } = require('./fields');
const { isLeaked } = require('./leaked');

// The longest address a mail server has to accept (RFC 5321).
const MAX_EMAIL = 254;
const MIN_PASSWORD = 12;
// For an app that does not know the new rules yet, and says eight itself.
const OLD_MIN_PASSWORD = 8;
const MAX_PASSWORD = 128;

// Characters with a meaning of their own in a mail header: a list, a comment,
// a quoted name, a group. An address carrying one can be read by the mail
// library as something other than the single address that was checked here.
const EMAIL = /^[^\s@,;:<>()[\]\\"]+@[^\s@,;:<>()[\]\\"]+\.[^\s@,;:<>()[\]\\"]+$/;

// The address as it is stored, or null when it is not one. Length first, so
// the pattern never runs over something enormous.
function cleanEmail(value) {
  if (typeof value !== 'string') return null;
  const email = value.trim().toLowerCase();
  return email.length <= MAX_EMAIL && EMAIL.test(email) ? email : null;
}

// Refuses a password that cannot be set, by throwing. Only for setting one:
// signing in with an old password is never refused for what it is.
//
// Length and not having leaked is all that is asked. Rules about capitals and
// signs make people write `Password1!`, and that is guessed first.
async function checkNewPassword(password, { rules, field = 'password' } = {}) {
  const min = rules === 2 ? MIN_PASSWORD : OLD_MIN_PASSWORD;
  if (password.length < min) throw new Invalid(field, 'short', `Password must be at least ${min} characters`, { min });
  if (password.length > MAX_PASSWORD) {
    throw new Invalid(field, 'long', `Password must be at most ${MAX_PASSWORD} characters`, { max: MAX_PASSWORD });
  }
  if (rules === 2 && (await isLeaked(password))) {
    throw new Invalid(field, 'leaked', 'This password is on lists of leaked passwords. Choose another one.');
  }
}

module.exports = { cleanEmail, checkNewPassword };
