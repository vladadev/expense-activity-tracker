import { askedAt, inviteState, isOwner, memberSince, nextOwner, refusal } from '../src/utils/household';
import { isLostMembership } from '../src/api/membershipLost';

const now = new Date('2026-12-25T10:00:00Z');
const until = (hours) => new Date(now.getTime() + hours * 3600000).toISOString();

describe('the invitation, as this phone can show it', () => {
  const mine = { code: 'K7QX4MTR8N', expiresAt: until(23.6) };

  test('none', () => {
    expect(inviteState({ invite: null }, null, now)).toEqual({ kind: 'none' });
    expect(inviteState({ invite: { expiresAt: until(-1) } }, null, now)).toEqual({ kind: 'none' });
    // Read from the cache of a version that knew nothing of this.
    expect(inviteState({}, null, now)).toEqual({ kind: 'none' });
  });

  test('made here, so the code is shown', () => {
    expect(inviteState({ invite: { expiresAt: mine.expiresAt } }, mine, now)).toEqual({ kind: 'code', code: mine.code, hours: 24 });
  });

  test('a phone whose clock is behind the server never says more than the day it lasts', () => {
    expect(inviteState({ invite: { expiresAt: until(24.01) } }, null, now).hours).toBe(24);
  });

  test('made on another phone, or before the app was closed: only that there is one', () => {
    expect(inviteState({ invite: { expiresAt: until(20.2) } }, null, now)).toEqual({ kind: 'hidden', hours: 21 });
  });

  test('a code of ours that is used, cancelled or replaced is not shown any more', () => {
    expect(inviteState({ invite: null }, mine, now)).toEqual({ kind: 'none' });
    expect(inviteState({ invite: { expiresAt: until(23.9) } }, mine, now).kind).toBe('hidden');
  });
});

describe('the owner', () => {
  const house = { owner: 'v', members: [{ _id: 'v', name: 'Vladimir' }, { _id: 't', name: 'Tijana' }, { _id: 'm', name: 'Marko' }] };

  test('is whoever the server says, and nobody when it says nothing', () => {
    expect(isOwner(house, 'v')).toBe(true);
    expect(isOwner(house, 't')).toBe(false);
    expect(isOwner({ members: house.members }, 'v')).toBe(false);
    expect(isOwner({}, undefined)).toBe(false);
  });

  test('leaving hands it to the longest-standing of the others; a member leaving hands over nothing', () => {
    expect(nextOwner(house, 'v')).toEqual(house.members[1]);
    expect(nextOwner(house, 't')).toBeNull();
  });
});

describe('when', () => {
  const t = (key, p) => `${key}|${Object.values(p || {}).join('|')}`;
  const local = (day, h, m) => new Date(2026, 11, day, h, m);

  test('somebody asked to come in', () => {
    expect(askedAt(local(25, 18, 40), t, 'sr', local(25, 19, 0))).toBe('household.today|18:40');
    expect(askedAt(local(24, 23, 59), t, 'sr', local(25, 0, 5))).toBe('household.yesterday|23:59');
    expect(askedAt(local(20, 9, 5), t, 'sr', local(25, 19, 0))).toBe('household.onDay|20. decembra|09:05');
    expect(askedAt(local(20, 9, 5), t, 'en', local(25, 19, 0))).toBe('household.onDay|December 20|09:05');
  });

  test('somebody became a member, with the year only when it is another one', () => {
    expect(memberSince(new Date(2026, 6, 3), 'sr', local(25, 1, 0))).toBe('3. jula');
    expect(memberSince(new Date(2025, 6, 3), 'sr', local(25, 1, 0))).toBe('3. jula 2025.');
    expect(memberSince(new Date(2025, 6, 3), 'en', local(25, 1, 0))).toBe('July 3, 2025');
    expect(memberSince(undefined, 'sr')).toBeNull();
  });
});

describe('a refusal in words', () => {
  const err = (status, data) => ({ response: { status, data } });
  test.each([
    [err(404, { code: 'WRONG_CODE' }), 'household.no.WRONG_CODE', undefined],
    [err(409, { code: 'FULL' }), 'household.no.FULL', undefined],
    [err(409, { code: 'ALREADY_IN' }), 'household.no.ALREADY_IN', undefined],
    [err(409, { code: 'WAITING_APPROVAL' }), 'household.no.WAITING_APPROVAL', undefined],
    [err(404, { code: 'NOT_WAITING' }), 'household.no.NOT_WAITING', undefined],
    [err(403, { code: 'NOT_OWNER' }), 'household.no.NOT_OWNER', undefined],
    [err(429, { code: 'SLOW_DOWN', retryAfter: 61 }), 'slowDown', { count: 2 }],
    [err(429, { code: 'SLOW_DOWN', retryAfter: 60 }), 'slowDown', { count: 1 }],
    [err(500, {}), 'toast.saveFailed', undefined],
    [{ code: 'ERR_NETWORK' }, 'toast.needsConnection', undefined],
  ])('%#', (e, key, params) => {
    expect(refusal(e)).toEqual({ key, params });
  });
});

describe('when an answer means "you are not in this household any more"', () => {
  const base = { status: 403, code: 'NOT_A_MEMBER', sentHousehold: 'a', activeHousehold: 'a', paused: false };

  test('a refusal for the household that is open', () => {
    expect(isLostMembership(base)).toBe(true);
  });

  test('not any other refusal', () => {
    expect(isLostMembership({ ...base, code: 'NOT_OWNER' })).toBe(false);
    expect(isLostMembership({ ...base, status: 404 })).toBe(false);
  });

  test('not for another household, such as an entry sent late or a switch since', () => {
    expect(isLostMembership({ ...base, sentHousehold: 'b' })).toBe(false);
    expect(isLostMembership({ ...base, sentHousehold: undefined })).toBe(false);
  });

  test('not while the person is leaving it themselves', () => {
    expect(isLostMembership({ ...base, paused: true })).toBe(false);
  });
});
