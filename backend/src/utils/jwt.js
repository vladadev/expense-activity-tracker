const jwt = require('jsonwebtoken');

// `tv` is the account's token version. A new password raises it, and every
// token carrying an older number is refused, so a phone signed in before the
// change is signed out on its next request. A token without one (issued
// before this existed) counts as version 0.
function signToken(user) {
  const claims = { sub: user._id.toString(), name: user.name, tv: user.tokenVersion || 0 };
  return jwt.sign(claims, process.env.JWT_SECRET, {
    expiresIn: '30d',
  });
}

function verifyToken(token) {
  return jwt.verify(token, process.env.JWT_SECRET);
}

module.exports = { signToken, verifyToken };
