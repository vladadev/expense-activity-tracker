// How much one internet address may ask for.
//
// These stop one place from working through many accounts. Guessing at a single
// account is held back per account, in utils/slowDown.js and
// utils/mailedCodes.js, and those survive a restart.
//
// The counts here are in memory. A restart, and so every deploy, empties them;
// with a second instance each would count on its own, which doubles what one
// address gets. Both are acceptable for a second line of defence. With more
// instances the counts would have to move to a shared store.
//
// An address is not a person: a home shares one, and so can many phones on one
// mobile network. That is why the numbers are well above what one household
// needs, and why only refused tries count wherever the right answer is common.
const rateLimit = require('express-rate-limit');
const { tooSoon } = require('../utils/slowDown');

const MINUTE = 60 * 1000;

// Asking for a code is counted whatever the answer: each can send a mail, and
// the mailbox has a daily limit.
const LIMITS = {
  login: { path: '/api/auth/login', windowMs: 15 * MINUTE, max: 20, onlyRefused: true },
  signUpCode: { path: '/api/auth/register/start', windowMs: 60 * MINUTE, max: 10 },
  signUp: { path: '/api/auth/register/finish', windowMs: 60 * MINUTE, max: 20, onlyRefused: true },
  forgot: { path: '/api/auth/forgot-password', windowMs: 60 * MINUTE, max: 10 },
  reset: { path: '/api/auth/reset-password', windowMs: 60 * MINUTE, max: 20, onlyRefused: true },
  // A phone that is refused stops asking, so this is only for guessing.
  refresh: { path: '/api/auth/refresh', windowMs: 15 * MINUTE, max: 30, onlyRefused: true },
  // The second step at sign-in, and the way around it for a lost phone.
  second: { path: '/api/auth/second-step', windowMs: 15 * MINUTE, max: 20, onlyRefused: true },
  lost: { path: '/api/auth/second-step/lost', windowMs: 60 * MINUTE, max: 10 },
  lostCode: { path: '/api/auth/second-step/lost/confirm', windowMs: 60 * MINUTE, max: 20, onlyRefused: true },
  password: { path: '/api/auth/change-password', windowMs: 15 * MINUTE, max: 20, onlyRefused: true },
  join: { path: '/api/households/join', windowMs: 15 * MINUTE, max: 20, onlyRefused: true },
};

const limiter = ({ windowMs, max, onlyRefused = false }, handler) =>
  rateLimit({
    windowMs,
    limit: max,
    skipSuccessfulRequests: onlyRefused,
    standardHeaders: true,
    legacyHeaders: false,
    ipv6Subnet: 56,
    ...(handler ? { handler } : { message: { error: 'Too many requests. Slow down and try again shortly.' } }),
  });

const waitForReset = (req, res) => tooSoon(res, Math.max(1, Math.ceil((req.rateLimit.resetTime - Date.now()) / 1000)));

function useLimits(app) {
  // Broad ceiling: generous enough that normal use never notices, low enough
  // to blunt a scripted hammering.
  app.use('/api', limiter({ windowMs: MINUTE, max: 300 }));
  // For exactly that path: `use` would count what is under it as well.
  for (const limit of Object.values(LIMITS)) app.post(limit.path, limiter(limit, waitForReset));
}

module.exports = { LIMITS, useLimits };
