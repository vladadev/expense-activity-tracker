// Small rules the sign-in screens share, kept out of the screen so they can be
// tested: what counts as an email, and how a pasted code is cleaned up.

export function isEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || '').trim());
}

// Invite codes are six of A-Z and 2-9 (see backend/src/utils/household.js).
// People paste them with spaces, dashes or in lower case; none of that is
// worth an error message.
export function cleanInviteCode(value) {
  return String(value || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6);
}

export function cleanResetCode(value) {
  return String(value || '')
    .replace(/\D/g, '')
    .slice(0, 6);
}

// The server answers a refused reset with { code: 'wrong', triesLeft } or
// { code: 'expired' }. No body at all means no answer reached the phone.
export function resetFailure(body) {
  if (!body) return { kind: 'network', triesLeft: null };
  if (body.code === 'wrong') return { kind: 'wrong', triesLeft: body.triesLeft ?? null };
  if (body.code === 'expired') return { kind: 'expired', triesLeft: 0 };
  return { kind: 'other', triesLeft: null };
}
