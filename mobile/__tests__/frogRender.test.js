import { act, create } from 'react-test-renderer';
import PoseFrog, { PeekFrog } from '../src/components/pond/PoseFrog';
import EmptyState from '../src/components/EmptyState';
import { POSES } from '../src/components/pond/frogPoses';

// Every pose, both ways it is drawn, in both themes, has to render. A pose
// that throws is a screen that crashes on the phone — the one failure a
// screenshot of the canvas can never show.
let mockDark = false;
jest.mock('../src/context/ThemeContext', () => ({
  useTheme: () => ({
    theme: {
      isDark: mockDark,
      surface: '#FFFFFF',
      border: '#DDDDDD',
      text: '#111111',
      textSecondary: '#666666',
      primary: '#2FA383',
    },
  }),
}));

function renders(el) {
  let tree;
  act(() => {
    tree = create(el);
  });
  const ok = !!tree.toJSON();
  act(() => tree.unmount());
  return ok;
}

describe.each([false, true])('dark %s', (isDark) => {
  beforeAll(() => {
    mockDark = isDark;
  });
  test.each(POSES)('%s renders full and peeking', (pose) => {
    expect(renders(<PoseFrog pose={pose} size={109} />)).toBe(true);
    expect(renders(<PeekFrog pose={pose} width={100} />)).toBe(true);
    expect(renders(<PoseFrog pose={pose} size={60} still />)).toBe(true);
  });
  test('the empty card renders in all three sizes', () => {
    expect(renders(<EmptyState pose="wave" title="T" text="x" />)).toBe(true);
    expect(renders(<EmptyState size="compact" pose="search" title="T" text="x" />)).toBe(true);
    expect(renders(<EmptyState size="row" text="x" link="Dodaj" onPress={() => {}} />)).toBe(true);
    expect(renders(<EmptyState size="row" frog={false} text="x" />)).toBe(true);
  });
});
