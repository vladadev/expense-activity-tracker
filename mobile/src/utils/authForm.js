import { slowDown } from './household';

// Small rules the sign-in screens share, kept out of the screen so they can be
// tested: what counts as an email, and how a pasted code is cleaned up.

export function isEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || '').trim());
}

// Invite codes are ten of A-Z and 2-9 (see backend/src/utils/invite.js).
// People paste them with spaces, dashes or in lower case; none of that is
// worth an error message.
export const INVITE_LENGTH = 10;

export function cleanInviteCode(value) {
  return String(value || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, INVITE_LENGTH);
}

// In two halves, which is how a code is read aloud and copied down.
export function groupInviteCode(code) {
  const c = String(code || '');
  return c.length > 5 ? `${c.slice(0, 5)} ${c.slice(5)}` : c;
}

export function cleanResetCode(value) {
  return String(value || '')
    .replace(/\D/g, '')
    .slice(0, 6);
}

// Wrong, too old, used or guessed at too often: the server does not say which,
// since that would tell who has an account. The other two are what it said
// before it stopped, should it ever be put back to that.
export const isBadCode = (err) => ['BAD_CODE', 'wrong', 'expired'].includes(err?.response?.data?.code);

// The first step was too long ago, or the password has changed since.
export const isStartAgain = (err) => err?.response?.data?.code === 'START_AGAIN';

// What the app opens with after signing up with a code: [kind, text], or null
// when there is nothing to say.
export function signUpNotice({ asked, joinError }, t) {
  if (asked) return ['success', t('auth.asked')];
  if (!joinError) return null;
  if (joinError.key === 'household.no.WRONG_CODE') return ['error', t('auth.joinFailed')];
  return ['error', `${t('auth.accountReady')} ${t(joinError.key, joinError.params)}`];
}

export function signInFailure(err, t) {
  const wait = slowDown(err);
  if (wait) return t(wait.key, wait.params);
  if (err.response?.status === 401) return t('auth.wrongCredentials');
  return err.response?.data?.error || t('login.failedMessage');
}
