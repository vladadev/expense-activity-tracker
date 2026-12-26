const jwt = require('jsonwebtoken');

const ACCESS_SECONDS = 15 * 60;
const MIN_SECRET_BYTES = 32;
const OURS = { issuer: 'pond-keep', audience: 'pond-keep-app' };

// The key that signs, then the one from before it, which only checks. To change
// the key: the old value into JWT_SECRET_PREVIOUS, a new one into JWT_SECRET,
// and the old one out again after 30 days.
const secrets = () => [process.env.JWT_SECRET, process.env.JWT_SECRET_PREVIOUS].filter(Boolean);

function assertSecrets() {
  const all = secrets();
  if (!process.env.JWT_SECRET || all.some((s) => Buffer.byteLength(s) < MIN_SECRET_BYTES)) {
    throw new Error(`JWT_SECRET must be at least ${MIN_SECRET_BYTES} bytes long`);
  }
}

// For app versions that do not know about sessions. `tv` is the account's token
// version. A new password raises it, and every token carrying an older number
// is refused. A token without one (issued before this existed) counts as 0.
//
// To be switched off once both phones have the app with sessions: nothing but a
// new password ends one of these before its 30 days are over.
function signToken(user) {
  const claims = { sub: user._id.toString(), name: user.name, tv: user.tokenVersion || 0 };
  return jwt.sign(claims, process.env.JWT_SECRET, { expiresIn: '30d' });
}

// The short token of one device: `sid` is its session, `g` the renewal it is from.
function signAccess(user, session) {
  const claims = { sub: String(user._id), sid: String(session._id), g: session.generation, tv: user.tokenVersion || 0 };
  return jwt.sign(claims, process.env.JWT_SECRET, { expiresIn: ACCESS_SECONDS, ...OURS });
}

function verifyToken(token) {
  let failed;
  for (const secret of secrets()) {
    try {
      const payload = jwt.verify(token, secret, { algorithms: ['HS256'] });
      if (payload.sid !== undefined && (payload.iss !== OURS.issuer || payload.aud !== OURS.audience)) {
        throw new jwt.JsonWebTokenError('not issued for this app');
      }
      return payload;
    } catch (err) {
      // "Expired" says more than "wrong signature", whichever key said it.
      if (!failed || err.name === 'TokenExpiredError') failed = err;
    }
  }
  throw failed;
}

module.exports = { signToken, signAccess, verifyToken, secrets, assertSecrets, ACCESS_SECONDS };
