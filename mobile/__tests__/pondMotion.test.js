import { act, create } from 'react-test-renderer';
import { PondPad } from '../src/components/EmptyState';
import { ringPhase, swipeOutcome } from '../src/components/pondMotion';

jest.mock('../src/context/ThemeContext', () => ({
  useTheme: () => ({
    theme: { isDark: true, surface: '#1A2421', border: '#2A3531', text: '#FFFFFF', textSecondary: '#99A', primary: '#2FA383' },
  }),
}));

describe('ringPhase', () => {
  test('a ring with no offset runs 0 to 1 with the clock', () => {
    const r = ringPhase(0);
    expect(r.inputRange[0]).toBe(0);
    expect(r.outputRange[0]).toBe(0);
    expect(r.inputRange[r.inputRange.length - 1]).toBe(1);
    expect(r.outputRange[r.outputRange.length - 1]).toBe(1);
  });
  test('an offset ring starts part way and wraps back to 0 once', () => {
    const r = ringPhase(1 / 3);
    expect(r.outputRange[0]).toBeCloseTo(1 / 3);
    // at clock 2/3 it reaches 1, then jumps to 0 and climbs back to 1/3
    [0, 2 / 3, 2 / 3 + 0.0001, 1].forEach((v, i) => expect(r.inputRange[i]).toBeCloseTo(v, 6));
    [1 / 3, 1, 0, 1 / 3].forEach((v, i) => expect(r.outputRange[i]).toBeCloseTo(v, 6));
  });
  test('ranges always increase', () => {
    [0, 0.25, 0.5, 0.9].forEach((o) => {
      const { inputRange } = ringPhase(o);
      for (let i = 1; i < inputRange.length; i += 1) expect(inputRange[i]).toBeGreaterThan(inputRange[i - 1]);
    });
  });
});

describe('swipeOutcome', () => {
  test('a short drag springs back', () => {
    expect(swipeOutcome({ dx: 30, dy: 0, vx: 0.1, vy: 0 })).toBe(null);
  });
  test('far enough sideways throws it that way', () => {
    expect(swipeOutcome({ dx: 120, dy: 4, vx: 0.2, vy: 0 })).toBe('right');
    expect(swipeOutcome({ dx: -120, dy: 4, vx: -0.2, vy: 0 })).toBe('left');
  });
  test('a quick flick counts even when short', () => {
    expect(swipeOutcome({ dx: 40, dy: 0, vx: 0.9, vy: 0 })).toBe('right');
  });
  test('pushed up, it goes up', () => {
    expect(swipeOutcome({ dx: 5, dy: -50, vx: 0, vy: -0.3 })).toBe('up');
  });
  test('pulled down, it stays', () => {
    expect(swipeOutcome({ dx: 0, dy: 80, vx: 0, vy: 0.9 })).toBe(null);
  });
});

test('the lily pad has three rings leaving it', () => {
  let tree;
  act(() => {
    tree = create(<PondPad pose="wave" />);
  });
  expect(tree.root.findAll((n) => n.props.testID === 'pad-ring' && typeof n.type === 'string').length).toBe(3);
  act(() => tree.unmount());
});
