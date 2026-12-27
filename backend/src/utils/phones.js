const User = require('../models/User');
const Session = require('../models/Session');

// The phones to notify, per person: every device they are signed in on.
async function phonesOf(userIds) {
  const [users, sessions] = await Promise.all([
    User.find({ _id: { $in: userIds } }).select('tokenVersion').lean(),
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
    if (own.length) phones.set(String(user._id), [...new Set(own)]);
  }
  return phones;
}

// One phone, one account. Whoever used it before must not go on having their
// household's notifications shown on it.
async function ownPhone(sessionId, expoPushToken) {
  await Session.updateMany({ expoPushToken, _id: { $ne: sessionId } }, { expoPushToken: null });
  await Session.updateOne({ _id: sessionId }, { expoPushToken });
}

module.exports = { phonesOf, ownPhone };
