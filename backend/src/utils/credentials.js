// What counts as an email address and as a new password, for every route and
// script that takes one.

// The longest address a mail server has to accept (RFC 5321).
const MAX_EMAIL = 254;
const MIN_PASSWORD = 8;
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

// Why a password cannot be set, or null. Only for setting one: signing in
// with an old password is never refused for its length.
function passwordProblem(password, label = 'Password') {
  if (password.length < MIN_PASSWORD) return `${label} must be at least ${MIN_PASSWORD} characters`;
  if (password.length > MAX_PASSWORD) return `${label} must be at most ${MAX_PASSWORD} characters`;
  return null;
}

module.exports = { cleanEmail, passwordProblem };
