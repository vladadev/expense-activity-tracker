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

// The short token of one device: `sid` is its session, `g` the renewal it is
// from, `tv` the account's token version. A new password raises that version,
// and every token carrying an older number is refused.
function signAccess(user, session) {
  const claims = { sub: String(user._id), sid: String(session._id), g: session.generation, tv: user.tokenVersion || 0 };
  return jwt.sign(claims, process.env.JWT_SECRET, { expiresIn: ACCESS_SECONDS, ...OURS });
}

// What the first step of a sign-in gives when there is a second one: that it was
// passed, and by which way in ('login' or 'reset'). Good for a quarter of an
// hour, and for nothing else: its audience is not the app's.
const TICKET = { issuer: OURS.issuer, audience: 'pond-keep-second-step' };
const signTicket = (user, way) =>
  jwt.sign({ sub: String(user._id), tv: user.tokenVersion || 0, way }, process.env.JWT_SECRET, { expiresIn: 15 * 60, ...TICKET });

const verifyToken = (token) => verify(token, OURS);
const verifyTicket = (token) => verify(token, TICKET);

function verify(token, whose) {
  let failed;
  for (const secret of secrets()) {
    try {
      return jwt.verify(token, secret, { algorithms: ['HS256'], ...whose });
    } catch (err) {
      // "Expired" says more than "wrong signature", whichever key said it.
      if (!failed || err.name === 'TokenExpiredError') failed = err;
    }
  }
  throw failed;
}

module.exports = { signAccess, verifyToken, signTicket, verifyTicket, secrets, assertSecrets, ACCESS_SECONDS };
