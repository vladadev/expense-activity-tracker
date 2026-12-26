// Signed-in devices, and the two tokens each of them has.
//
// The short one goes with every request and lasts 15 minutes. The long one lasts
// 30 days, does nothing but fetch the next pair, and is replaced each time. So a
// device in use stays signed in, and a copy of an old long token gives itself
// away: the phone has moved on, and nobody else should have it.
//
// The difficulty is a phone that loses the answer. It has only the old token and
// must be let through, or bad reception would sign people out. Two things make
// that safe. The next long token is derived from the one before it, so asking
// twice, or eight times at once, gives the same one. And the old one is taken
// only until the new pair has been used, which proves that the answer arrived;
// plus a moment longer, for a repeat still on its way.
const crypto = require('crypto');
const Session = require('../models/Session');
const User = require('../models/User');
const { signAccess, secrets } = require('./jwt');
const { cleanName } = require('./names');

const KEEP_MS = 30 * 24 * 60 * 60 * 1000;
const LATE_MS = 2 * 60 * 1000;
const MAX_DEVICES = 20;
const LONG_TOKEN = /^([\w-]{32})\.([\w-]{43})$/;

const hashOf = (token) => crypto.createHash('sha256').update(token).digest('hex');
const nextFrom = (family, token, secret) =>
  `${family}.${crypto.createHmac('sha256', secret).update(`refresh:${token}`).digest('base64url')}`;
const until = () => new Date(Date.now() + KEEP_MS);

const pair = (user, session, refreshToken) => ({ token: signAccess(user, session), refreshToken });

// `oldToken` is the one from before sessions, when it is being exchanged.
async function startSession(user, device, oldToken) {
  const exchanged = oldToken ? hashOf(oldToken) : null;
  // The same exchange again: the first answer never arrived.
  if (exchanged) await Session.deleteMany({ user: user._id, exchanged, confirmed: false });

  const family = crypto.randomBytes(24).toString('base64url');
  const refreshToken = `${family}.${crypto.randomBytes(32).toString('base64url')}`;
  const session = await Session.create({
    user: user._id,
    family,
    refreshHash: hashOf(refreshToken),
    tv: user.tokenVersion || 0,
    exchanged,
    device: cleanName(device),
    expiresAt: until(),
  });

  const surplus = await Session.find({ user: user._id }).sort({ lastUsedAt: -1, _id: -1 }).skip(MAX_DEVICES).select('_id').lean();
  if (surplus.length) await Session.deleteMany({ _id: { $in: surplus.map((s) => s._id) } });
  return pair(user, session, refreshToken);
}

const ENDED = { refused: 'session-ended' };

// The next pair for a long token, or { refused: why }.
async function renew(token) {
  const [, family] = (typeof token === 'string' && LONG_TOKEN.exec(token)) || [];
  if (!family) return ENDED;
  const session = await Session.findOne({ family }).lean();
  if (!session || session.expiresAt <= new Date()) return ENDED;

  const user = await User.findById(session.user).select('tokenVersion').lean();
  if (!user) return ENDED;
  if (session.tv !== (user.tokenVersion || 0)) return { refused: 'password-changed' };

  const hash = hashOf(token);
  const now = new Date();
  const next = nextFrom(family, token, process.env.JWT_SECRET);
  const moved = await Session.findOneAndUpdate(
    { _id: session._id, refreshHash: hash },
    {
      $set: { refreshHash: hashOf(next), previousHash: hash, confirmed: false, rotatedAt: now, lastUsedAt: now, expiresAt: until() },
      $inc: { generation: 1 },
    },
    { new: true }
  ).lean();
  if (moved) return pair(user, moved, next);

  // Not the latest one. Read again: another request may just have moved it on.
  const current = await Session.findById(session._id).lean();
  if (!current) return ENDED;
  const repeat = current.previousHash === hash && (!current.confirmed || now - current.rotatedAt < LATE_MS);
  // Both keys are tried, in case the key was changed between the two requests.
  const same = repeat && secrets().map((s) => nextFrom(family, token, s)).find((t) => hashOf(t) === current.refreshHash);
  if (same) return pair(user, current, same);

  // A token already spent. Which of the two has the copy cannot be known, so
  // the device is signed out, and its owner signs in again.
  await Session.deleteOne({ _id: current._id });
  return ENDED;
}

// The first request with the latest tokens: from now on the old one is a copy.
const confirm = (session) =>
  Session.updateOne({ _id: session._id, generation: session.generation }, { confirmed: true });

// After the account's token version has gone up: this device goes along.
async function keepSession(user, sessionId) {
  const session = await Session.findOneAndUpdate({ _id: sessionId, user: user._id }, { tv: user.tokenVersion }, { new: true }).lean();
  return session && signAccess(user, session);
}

module.exports = { startSession, renew, confirm, keepSession };
