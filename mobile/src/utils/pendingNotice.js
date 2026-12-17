// One message carried across the moment of signing in.
//
// The sign-in screen is drawn outside the app's toast host — the host lives in
// the signed-in tree — so a result it wants to report ("welcome to …", or "the
// invite code did not work") is left here and shown by `PendingNotice` once
// the app has opened.
let pending = null;

export function leaveNotice(kind, text) {
  pending = { kind, text };
}

export function takeNotice() {
  const n = pending;
  pending = null;
  return n;
}
