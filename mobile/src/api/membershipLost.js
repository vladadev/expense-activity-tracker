// The server refuses a household to somebody who is no longer in it. This
// decides which refusals mean "the household that is open here is gone", and
// calls whoever asked to hear about it — HouseholdContext, which moves the app
// to another one. Before, every screen said "could not load" until the app
// was closed and opened again.

export function isLostMembership({ status, code, sentHousehold, activeHousehold, paused }) {
  if (status !== 403 || code !== 'NOT_A_MEMBER' || paused || !sentHousehold) return false;
  // An entry sent late, or a request from before a switch, is refused for a
  // household that is not on screen.
  return String(sentHousehold) === String(activeHousehold);
}

let listener = null;
let pauses = 0;

export function onMembershipLost(fn) {
  listener = fn;
  return () => {
    if (listener === fn) listener = null;
  };
}

export function notifyMembershipLost(household) {
  if (listener) listener(String(household));
}

// Held while this phone itself leaves: a request already on its way comes
// back refused, and that is not news.
export function pauseMembershipLost() {
  pauses += 1;
  let released = false;
  return () => {
    if (!released) {
      released = true;
      pauses -= 1;
    }
  };
}

export function membershipLostPaused() {
  return pauses > 0;
}
