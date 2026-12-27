// Whether a password is among those that leaked somewhere, asked of Have I Been
// Pwned. Lists like that are what is tried first on somebody's account.
//
// The password never leaves the server, and neither does its whole hash: the
// service gets the first five characters, answers with every leaked hash that
// begins so, several hundred of them, and the rest is compared here. Padding
// makes the answers of one length, so that not even that says anything.
const crypto = require('crypto');

const TIMEOUT_MS = 1500;

const service = {
  async ask(start) {
    const res = await fetch(`https://api.pwnedpasswords.com/range/${start}`, {
      headers: { 'Add-Padding': 'true', 'User-Agent': 'password-check' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`answered ${res.status}`);
    return res.text();
  },
};
// The tests put their own here.
if (process.env.NODE_ENV === 'test') service.ask = async () => '';

// False when the service does not answer in time: somebody else's outage must
// not keep people from setting a password.
async function isLeaked(password) {
  const hash = crypto.createHash('sha1').update(password).digest('hex').toUpperCase();
  try {
    const rows = await service.ask(hash.slice(0, 5));
    // One made up as padding has a count of 0.
    return rows.split(/\r?\n/).some((row) => {
      const [rest, seen] = row.split(':');
      return rest === hash.slice(5) && Number(seen) > 0;
    });
  } catch (err) {
    console.warn('Leaked passwords could not be checked:', err.message);
    return false;
  }
}

module.exports = { isLeaked, service };
