// The account's own password, asked for again by somebody already signed in, so
// that a phone left unlocked is not enough to change how the account is kept.
const User = require('../models/User');
const passwords = require('./passwords');
const { keyFor, take, forgive, tooSoon } = require('./slowDown');

// The account when the password is right. Otherwise it has answered.
async function askPassword(req, res, password) {
  const user = await User.findById(req.userId);
  if (!user) return void res.status(404).json({ error: 'Account not found' });

  const key = keyFor('password', req.userId);
  const wait = await take(key);
  if (wait > 0) return void tooSoon(res, wait);
  if (!(await passwords.matches(password, user.passwordHash))) {
    return void res.status(401).json({ error: 'Current password is incorrect' });
  }
  await forgive(key);
  return user;
}

module.exports = { askPassword };
