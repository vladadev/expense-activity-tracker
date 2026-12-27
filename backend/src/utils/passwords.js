// How a password is kept, and compared.
const bcrypt = require('bcryptjs');

const COST = 10;

const hash = (password) => bcrypt.hash(password, COST);

// Compared with when there is no account, so that it costs the same as one.
const nobodys = hash('nobody has this password');

const matches = async (password, kept) => {
  const right = await bcrypt.compare(password, kept || (await nobodys));
  return right && Boolean(kept);
};

module.exports = { hash, matches };
