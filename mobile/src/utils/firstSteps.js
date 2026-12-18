// The "first three steps" card on Home, for a household that is new to the
// person looking at it. Nothing is stored on the server: whether a step is
// done is read from what has actually been entered, and whether the card is
// still wanted lives on the phone, per person and household.

export const FRESH_DAYS = 14;

export const firstStepsKey = (userId, householdId) => `firstSteps:${userId}:${householdId}`;

// What to do with the card, from what the phone remembers (`stored`: null,
// 'done' or '{"v":…}') and when this person joined. `store` is what to write
// back, or null for nothing. The variant is fixed the first time: a household
// you made alone keeps its "invite" step after the partner arrives (ticked),
// rather than the card changing shape under you.
export function decideFirstSteps({ stored, joinedAt, memberCount, now = new Date() }) {
  if (stored === 'done') return { show: false, store: null };
  if (stored) {
    try {
      const { v } = JSON.parse(stored);
      if (v === 'creator' || v === 'joined') return { show: true, variant: v, store: null };
    } catch {
      // Unreadable: decide afresh below.
    }
  }
  if (!joinedAt) return { show: false, store: null };
  const age = (now.getTime() - new Date(joinedAt).getTime()) / 86400000;
  if (!(age <= FRESH_DAYS)) return { show: false, store: 'done' };
  const variant = memberCount > 1 ? 'joined' : 'creator';
  return { show: true, variant, store: JSON.stringify({ v: variant }) };
}

const idOf = (owner) => String(owner && typeof owner === 'object' ? owner._id ?? owner.id : owner);

export function stepsDone({ variant, viewerId, memberCount, income, expenses }) {
  const mine = (r) => idOf(r.owner) === String(viewerId);
  const done = {
    income: (income || []).some(mine),
    expense: (expenses || []).some(mine),
    invite: memberCount > 1,
  };
  const keys = variant === 'joined' ? ['income', 'expense'] : ['income', 'expense', 'invite'];
  const count = keys.filter((k) => done[k]).length;
  return { ...done, count, total: keys.length, all: count === keys.length };
}

// Where "since you joined" starts, as a day. An expense is stored under its
// day (midnight), so counting from the exact moment of joining left out an
// expense entered for that same day: the first one, in practice.
export function stepsSince(joinedAt) {
  const d = new Date(joinedAt);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
