// Changes an account's password from the server's side, for when the app
// cannot: nobody is signed in and the reset mail does not arrive.
//
// The new password is typed at the prompt, never passed as an argument —
// command-line arguments end up in shell history.
//
// Usage: npm run change:password -- someone@example.com
require('dotenv').config();
const readline = require('readline');
const bcrypt = require('bcryptjs');
const connectDB = require('../config/db');
const User = require('../models/User');
const { cleanEmail, passwordProblem } = require('./credentials');

function ask(question) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => rl.question(question, (answer) => {
    rl.close();
    resolve(answer);
  }));
}

async function run() {
  const email = cleanEmail(process.argv[2]);
  if (!email) {
    console.error('Usage: npm run change:password -- <email>');
    process.exit(1);
  }

  await connectDB();

  const user = await User.findOne({ email });
  if (!user) {
    console.error(`No account found for ${email}`);
    process.exit(1);
  }

  console.log(`Changing the password for: ${user.name} (${user.email})\n`);
  const password = await ask('New password: ');
  const weak = passwordProblem(password);
  if (weak) {
    console.error(`${weak}.`);
    process.exit(1);
  }
  const confirm = await ask('Repeat it: ');
  if (password !== confirm) {
    console.error('The two entries do not match — nothing was changed.');
    process.exit(1);
  }

  const samePassword = await bcrypt.compare(password, user.passwordHash);
  if (samePassword) {
    console.error('That is the current password — choose a different one.');
    process.exit(1);
  }

  user.passwordHash = await bcrypt.hash(password, 10);
  // Tokens from before carry the old number and are refused.
  user.tokenVersion = (user.tokenVersion || 0) + 1;
  user.expoPushToken = null;
  await user.save();

  console.log(`\nPassword updated for ${user.email}.`);
  // Up to a minute, because the running server remembers who is signed in
  // for that long and does not hear about a write made by this script.
  console.log('Every phone using this account is signed out within a minute and asks for the new password.');
  process.exit(0);
}

run().catch((err) => {
  console.error('Failed:', err.message);
  process.exit(1);
});
