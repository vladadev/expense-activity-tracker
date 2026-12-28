// The server refuses a token once its account's password has changed (the
// token carries a version, and a new password raises it). This decides which
// refusals mean "this phone has been signed out", and calls whoever asked to
// hear about it — AuthContext, which signs out on the spot instead of leaving
// every screen to say "could not load" until the app is restarted.

// These answer 401 for a wrong password typed into a form. That is the form's
// own error, not the session ending.
const FORM_ROUTES = [
  '/auth/login',
  '/auth/register',
  '/auth/change-password',
  '/auth/reset-password',
  '/auth/forgot-password',
  '/auth/logout',
  '/auth/two-step',
  '/auth/second-step',
];

export const answersForm = (url) => FORM_ROUTES.some((route) => (url || '').startsWith(route));

export function isRevocation({ status, url, sentToken, currentToken, paused }) {
  if (status !== 401 || paused || !sentToken) return false;
  // Went out with a token this phone has since replaced: an answer about the
  // old one says nothing about the session now.
  if (sentToken !== currentToken) return false;
  return !answersForm(url);
}

let listener = null;
let pauses = 0;

export function onSessionRevoked(fn) {
  listener = fn;
  return () => {
    if (listener === fn) listener = null;
  };
}

// `reason` is the server's code: 'password-changed' when the account got a
// new password, 'session-ended' when this device was signed out or has not
// been used for 30 days.
export function notifyRevoked(reason) {
  if (listener) listener(reason);
}

// Held while this phone changes its own password: between the server raising
// the version and the new token arriving, a background request can come back
// refused, and that must not sign out the very phone that made the change.
export function pauseRevocation() {
  pauses += 1;
  let released = false;
  return () => {
    if (!released) {
      released = true;
      pauses -= 1;
    }
  };
}

export function revocationPaused() {
  return pauses > 0;
}
