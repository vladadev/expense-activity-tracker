const User = require('../models/User');
const Session = require('../models/Session');

// The phones to notify, per person: every device they are signed in on, and the
// one phone kept on the account itself by app versions from before sessions.
async function phonesOf(userIds) {
  const [users, sessions] = await Promise.all([
    User.find({ _id: { $in: userIds } }).select('expoPushToken tokenVersion').lean(),
    Session.find({ user: { $in: userIds }, expoPushToken: { $nin: [null, ''] }, expiresAt: { $gt: new Date() } })
      .select('user expoPushToken tv')
      .lean(),
  ]);
  const phones = new Map();
  for (const user of users) {
    const own = sessions
      // Signed out by a new password, though it may not know it yet.
      .filter((s) => String(s.user) === String(user._id) && s.tv === (user.tokenVersion || 0))
      .map((s) => s.expoPushToken);
    const all = [...new Set([...own, user.expoPushToken].filter(Boolean))];
    if (all.length) phones.set(String(user._id), all);
  }
  return phones;
}

// One phone, one account. Whoever used it before must not go on having their
// household's notifications shown on it.
async function ownPhone(req, expoPushToken) {
  await Promise.all([
    User.updateMany({ expoPushToken, ...(req.sessionId ? {} : { _id: { $ne: req.userId } }) }, { expoPushToken: null }),
    Session.updateMany({ expoPushToken, ...(req.sessionId ? { _id: { $ne: req.sessionId } } : {}) }, { expoPushToken: null }),
  ]);
  if (req.sessionId) await Session.updateOne({ _id: req.sessionId }, { expoPushToken });
  else await User.updateOne({ _id: req.userId }, { expoPushToken });
}

module.exports = { phonesOf, ownPhone };
