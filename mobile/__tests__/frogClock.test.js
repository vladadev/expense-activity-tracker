import { shouldRun } from '../src/components/pond/useFrogClock';

// A frog moves only while someone can see it: its screen in front, the app in
// front, motion not turned off on the phone, and — for a pose that plays once —
// not already played.
describe('shouldRun', () => {
  const on = { focused: true, active: true, reduceMotion: false, still: false, done: false };
  test('runs when everything allows it', () => expect(shouldRun(on)).toBe(true));
  test.each(['focused', 'active'])('stops when not %s', (k) => expect(shouldRun({ ...on, [k]: false })).toBe(false));
  test.each(['reduceMotion', 'still', 'done'])('stops when %s', (k) => expect(shouldRun({ ...on, [k]: true })).toBe(false));
});
