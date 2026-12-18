import { decideFirstSteps, stepsDone, stepsSince, FRESH_DAYS } from '../src/utils/firstSteps';

const NOW = new Date('2026-12-18T10:00:00Z');
const daysAgo = (n) => new Date(NOW.getTime() - n * 86400000).toISOString();

describe('decideFirstSteps', () => {
  it('a household joined long ago never shows the card, and remembers that', () => {
    expect(decideFirstSteps({ stored: null, joinedAt: daysAgo(FRESH_DAYS + 1), memberCount: 2, now: NOW }))
      .toEqual({ show: false, store: 'done' });
  });
  it('a fresh household you made alone gets three steps', () => {
    expect(decideFirstSteps({ stored: null, joinedAt: daysAgo(1), memberCount: 1, now: NOW }))
      .toEqual({ show: true, variant: 'creator', store: '{"v":"creator"}' });
  });
  it('joining a household that already has someone gets two steps', () => {
    expect(decideFirstSteps({ stored: null, joinedAt: daysAgo(0), memberCount: 2, now: NOW }))
      .toEqual({ show: true, variant: 'joined', store: '{"v":"joined"}' });
  });
  it('keeps the variant it chose, even after the partner joins', () => {
    expect(decideFirstSteps({ stored: '{"v":"creator"}', joinedAt: daysAgo(3), memberCount: 2, now: NOW }))
      .toEqual({ show: true, variant: 'creator', store: null });
  });
  it('done stays done', () => {
    expect(decideFirstSteps({ stored: 'done', joinedAt: daysAgo(0), memberCount: 1, now: NOW })).toEqual({ show: false, store: null });
  });
  it('an unknown join date shows nothing rather than guessing', () => {
    expect(decideFirstSteps({ stored: null, joinedAt: null, memberCount: 1, now: NOW })).toEqual({ show: false, store: null });
  });
});

describe('stepsDone', () => {
  const me = 'u1';
  it('counts only what the viewer entered', () => {
    const r = stepsDone({
      variant: 'joined', viewerId: me, memberCount: 2,
      income: [{ owner: { _id: 'u2' } }], expenses: [{ owner: 'u1' }],
    });
    expect(r).toEqual({ income: false, expense: true, invite: true, count: 1, total: 2, all: false });
  });
  it('the invite step is done once anyone else is a member', () => {
    const r = stepsDone({ variant: 'creator', viewerId: me, memberCount: 2, income: [{ owner: me }], expenses: [{ owner: { _id: me } }] });
    expect(r).toEqual({ income: true, expense: true, invite: true, count: 3, total: 3, all: true });
  });
  it('alone with nothing entered, nothing is done', () => {
    const r = stepsDone({ variant: 'creator', viewerId: me, memberCount: 1, income: [], expenses: [] });
    expect(r).toEqual({ income: false, expense: false, invite: false, count: 0, total: 3, all: false });
  });
});

describe('stepsSince', () => {
  it('counts from the start of the joining day, so an expense dated today counts', () => {
    const joined = new Date(2026, 11, 18, 9, 47).toISOString();
    expect(stepsSince(joined)).toBe('2026-12-18');
  });
});
